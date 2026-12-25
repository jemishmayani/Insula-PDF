// Lists scanners and scans pages with Apple's ImageCaptureCore. Used by Insula PDF on macOS.
//   scan-mac list
//   scan-mac scan <id> <folder> flat|adf|duplex color|gray|bw <dpi> <width pt> <height pt>
import Foundation
import ImageCaptureCore

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(1) }
let args = CommandLine.arguments

final class Work: NSObject, ICDeviceBrowserDelegate, ICScannerDeviceDelegate {
    let browser = ICDeviceBrowser(); var found: [ICScannerDevice] = [], target: ICScannerDevice?, count = 0, picked = false
    func start() { browser.delegate = self; browser.browsedDeviceTypeMask = ICDeviceTypeMask(rawValue: ICDeviceTypeMask.scanner.rawValue | ICDeviceLocationTypeMask.local.rawValue | ICDeviceLocationTypeMask.shared.rawValue | ICDeviceLocationTypeMask.bonjour.rawValue)!; browser.start() }
    func key(_ d: ICDevice) -> String { d.persistentIDString ?? d.uuidString ?? d.name ?? "scanner" }
    func deviceBrowser(_ b: ICDeviceBrowser, didAdd d: ICDevice, moreComing: Bool) { guard let s = d as? ICScannerDevice else { return }; found.append(s); if args.count > 2, args[1] == "scan", key(s) == args[2], target == nil { target = s; s.delegate = self; s.requestOpenSession() } }
    func deviceBrowser(_ b: ICDeviceBrowser, didRemove d: ICDevice, moreGoing: Bool) { if d === target { fail("the scanner was disconnected") } }
    func didRemove(_ d: ICDevice) { if d === target { fail("the scanner was disconnected") } }
    func device(_ d: ICDevice, didOpenSessionWithError e: Error?) { if let e = e { fail(e.localizedDescription) } }
    func device(_ d: ICDevice, didCloseSessionWithError e: Error?) {}
    func deviceDidBecomeReady(_ d: ICDevice) { ready() }
    func ready() {
        guard let s = target, !picked else { return }; picked = true
        let feed = args[4] != "flat", want: ICScannerFunctionalUnitType = feed ? .documentFeeder : .flatbed
        let has = s.availableFunctionalUnitTypes.contains(NSNumber(value: want.rawValue)); if feed && !has { fail("this scanner has no feeder") }
        if s.selectedFunctionalUnit.type == want || !has { begin(s) } else { s.requestSelect(want) }
    }
    func scannerDevice(_ s: ICScannerDevice, didSelect u: ICScannerFunctionalUnit, error e: Error?) { if let e = e { fail(e.localizedDescription) }; if picked { begin(s) } }
    var begun = false
    func begin(_ s: ICScannerDevice) {
        if begun { return }; begun = true; let u = s.selectedFunctionalUnit, dpi = Int(args[6]) ?? 300
        s.transferMode = .fileBased; s.downloadsDirectory = URL(fileURLWithPath: args[3]); s.documentName = "p"; s.documentUTI = "public.jpeg"
        u.pixelDataType = args[5] == "color" ? .RGB : args[5] == "bw" ? .BW : .gray; u.bitDepth = args[5] == "bw" ? .depth1Bit : .depth8Bits
        if u.bitDepth == .depth1Bit { s.documentUTI = "public.png" }
        let l = u.supportedResolutions; u.resolution = l.contains(dpi) ? dpi : (l.first { $0 >= dpi } ?? l.last ?? dpi)
        u.measurementUnit = .inches; let p = u.physicalSize, w = (Double(args[7]) ?? 0) / 72, h = (Double(args[8]) ?? 0) / 72
        if let f = u as? ICScannerFunctionalUnitDocumentFeeder { f.duplexScanningEnabled = args[4] == "duplex" && f.supportsDuplexScanning; if !f.documentLoaded && f.supportsDuplexScanning { /* some feeders never report paper */ } }
        u.scanArea = NSRect(x: 0, y: 0, width: w > 0 ? min(Double(p.width), w) : Double(p.width), height: h > 0 ? min(Double(p.height), h) : Double(p.height)); s.requestScan()
    }
    func scannerDevice(_ s: ICScannerDevice, didScanTo url: URL) {
        count += 1; let to = URL(fileURLWithPath: args[3]).appendingPathComponent(String(format: "p%04d.", count) + (url.pathExtension.lowercased() == "png" ? "png" : "jpg")); if to != url { try? FileManager.default.moveItem(at: url, to: to) }
    }
    func scannerDevice(_ s: ICScannerDevice, didCompleteScanWithError e: Error?) { if let e = e, count == 0 { fail(e.localizedDescription) }; exit(count > 0 ? 0 : 1) }
}
let w = Work(); if args.count < 2 { fail("list or scan?") }
signal(SIGINT) { _ in exit(0) }
if args[1] == "scan" && args.count < 9 { fail("missing settings") }
w.start()
if args[1] == "list" { DispatchQueue.main.asyncAfter(deadline: .now() + 4) {
    for s in w.found { let t = s.availableFunctionalUnitTypes.map { $0.uintValue }, o: [String: Any] = ["id": w.key(s), "name": s.name ?? "Scanner", "flat": t.isEmpty || t.contains(ICScannerFunctionalUnitType.flatbed.rawValue), "adf": t.contains(ICScannerFunctionalUnitType.documentFeeder.rawValue), "duplex": t.contains(ICScannerFunctionalUnitType.documentFeeder.rawValue)]; if let d = try? JSONSerialization.data(withJSONObject: o), let x = String(data: d, encoding: .utf8) { print(x) } }
    exit(0) } } else { DispatchQueue.main.asyncAfter(deadline: .now() + 20) { if w.target == nil { fail("the scanner is no longer connected") } } }
RunLoop.main.run()
