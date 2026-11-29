// Connect to the keyboard that the one argument names, and read the encrypted
// ZMK Studio value. macOS must pair to read that value. The program writes
// nothing to the keyboard. It reads only the Battery Level value 2A19 and the
// Studio RPC value.
//
// scripts/pair.ts compiles this file and runs it. Read the header of that
// script for the exit codes and the Bluetooth permission.
import CoreBluetooth
import Foundation

let studioService = CBUUID(string: "00000000-0196-6107-C967-C5CFB1C2482A")
let studioRpc = CBUUID(string: "00000001-0196-6107-C967-C5CFB1C2482A")
let batteryService = CBUUID(string: "180F")
let batteryLevel = CBUUID(string: "2A19")
let boundSeconds = 120.0

// The two values that the program reads. It reads no other value.
let readableValues: Set<CBUUID> = [batteryLevel, studioRpc]

func say(_ text: String) {
  print(text)
  fflush(stdout)
}

// The Bluetooth name is the one argument. Exit 1 for each other usage.
func targetFromArguments() -> String {
  let arguments = CommandLine.arguments.dropFirst()
  guard arguments.count == 1, let name = arguments.first, !name.isEmpty else {
    FileHandle.standardError.write(Data("usage: pair-ble <Bluetooth name>\n".utf8))
    exit(1)
  }
  return name
}

let targetName = targetFromArguments()

final class Pairer: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
  var central: CBCentralManager!
  var target: CBPeripheral?

  override init() {
    super.init()
    central = CBCentralManager(delegate: self, queue: nil)
  }

  func centralManagerDidUpdateState(_ c: CBCentralManager) {
    switch c.state {
    case .poweredOn:
      say("scanning for \(targetName)")
      c.scanForPeripherals(withServices: nil)
    case .unauthorized:
      say("this terminal has no Bluetooth permission")
      exit(3)
    case .poweredOff:
      say("Bluetooth is off")
      exit(3)
    default:
      say("Bluetooth state \(c.state.rawValue)")
    }
  }

  func centralManager(
    _ c: CBCentralManager, didDiscover p: CBPeripheral,
    advertisementData ad: [String: Any], rssi: NSNumber
  ) {
    let name = (ad[CBAdvertisementDataLocalNameKey] as? String) ?? p.name
    guard name == targetName, target == nil else { return }
    say("found \(targetName), RSSI \(rssi), id \(p.identifier)")
    target = p
    p.delegate = self
    c.stopScan()
    c.connect(p)
  }

  func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
    say("connected")
    p.discoverServices([batteryService, studioService])
  }

  func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
    say("connect failed: \(String(describing: error))")
    exit(2)
  }

  func centralManager(
    _ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?
  ) {
    say("disconnected: \(String(describing: error))")
  }

  func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
    if let error {
      say("service discovery failed: \(error)")
      exit(2)
    }
    let services = p.services ?? []
    say("services: \(services.map { $0.uuid.uuidString })")
    if !services.contains(where: { $0.uuid == studioService }) {
      say("the keyboard shows no Studio service")
      exit(2)
    }
    for service in services {
      p.discoverCharacteristics(Array(readableValues), for: service)
    }
  }

  func peripheral(
    _ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?
  ) {
    for ch in s.characteristics ?? [] where readableValues.contains(ch.uuid) {
      say("reading \(ch.uuid.uuidString)")
      p.readValue(for: ch)
    }
  }

  func peripheral(_ p: CBPeripheral, didUpdateValueFor ch: CBCharacteristic, error: Error?) {
    if let error {
      say("read of \(ch.uuid.uuidString) failed: \(error)")
      return
    }
    if ch.uuid == batteryLevel {
      say("battery level: \(ch.value?.first.map { String($0) } ?? "none") %")
    }
    if ch.uuid == studioRpc {
      say("the encrypted read worked: the Mac and the keyboard are paired")
      DispatchQueue.main.asyncAfter(deadline: .now() + 5) {
        say("done")
        exit(0)
      }
    }
  }
}

let pairer = Pairer()
DispatchQueue.main.asyncAfter(deadline: .now() + boundSeconds) {
  if pairer.target == nil {
    say("no pairing after \(Int(boundSeconds)) s: the program did not find \(targetName)")
  } else {
    say(
      "no pairing after \(Int(boundSeconds)) s: the program found \(targetName),"
        + " but the encrypted read did not work")
  }
  exit(4)
}
RunLoop.main.run()
