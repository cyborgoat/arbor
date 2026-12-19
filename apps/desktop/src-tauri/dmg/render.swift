// Run on macOS with swift apps/desktop/src-tauri/dmg/render.swift.
// The checked-in TIFF is all the installer build needs.
import AppKit

let directory = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
// Match the Finder window and icon centers in tauri.installer.conf.json.
let window = NSSize(width: 660, height: 466)
let ink = NSColor(srgbRed: 0.10, green: 0.16, blue: 0.13, alpha: 1)
let pine = NSColor(srgbRed: 0.16, green: 0.31, blue: 0.23, alpha: 1)
let muted = NSColor(srgbRed: 0.31, green: 0.36, blue: 0.33, alpha: 1)

func text(_ string: String, at x: CGFloat, _ y: CGFloat, size: CGFloat,
          weight: NSFont.Weight = .regular, color: NSColor = ink, centered: Bool = false) {
    let label = NSAttributedString(string: string, attributes: [
        .font: NSFont.systemFont(ofSize: size, weight: weight), .foregroundColor: color
    ])
    let origin = centered ? x - label.size().width / 2 : x
    precondition(origin >= 0 && origin + label.size().width <= window.width - 24, string)
    label.draw(at: NSPoint(x: origin, y: y - label.size().height / 2))
}

func panel(_ rect: NSRect, radius: CGFloat, color: NSColor) {
    color.setFill()
    NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius).fill()
}

func drawGuide() {
    NSColor(srgbRed: 0.965, green: 0.963, blue: 0.942, alpha: 1).setFill()
    NSRect(origin: .zero, size: window).fill()
    text("Drag Arbor to Applications", at: 330, 32, size: 23, weight: .bold, centered: true)
    text("Then open Arbor from the Applications folder.", at: 330, 60,
         size: 14, color: muted, centered: true)

    // Finder supplies the real icons and labels. Keep their hit areas clear.
    panel(NSRect(x: 28, y: 84, width: 604, height: 192), radius: 20, color: .white)
    pine.withAlphaComponent(0.13).setFill()
    for x in stride(from: 58, through: 602, by: 16) {
        for y in stride(from: 104, through: 216, by: 16) {
            if (242...414).contains(x) && (136...184).contains(y) { continue }
            NSBezierPath(ovalIn: NSRect(x: CGFloat(x), y: CGFloat(y), width: 1.5, height: 1.5)).fill()
        }
    }
    let target = NSBezierPath(roundedRect: NSRect(x: 411, y: 98, width: 146, height: 132),
                              xRadius: 27, yRadius: 27)
    pine.withAlphaComponent(0.045).setFill()
    target.fill()
    pine.withAlphaComponent(0.45).setStroke()
    target.lineWidth = 1.5
    target.setLineDash([5, 5], count: 2, phase: 0)
    target.stroke()
    let arrow = NSBezierPath()
    arrow.move(to: NSPoint(x: 277, y: 164))
    arrow.line(to: NSPoint(x: 383, y: 164))
    arrow.move(to: NSPoint(x: 370, y: 151))
    arrow.line(to: NSPoint(x: 383, y: 164))
    arrow.line(to: NSPoint(x: 370, y: 177))
    arrow.lineWidth = 4
    arrow.lineCapStyle = .round
    arrow.lineJoinStyle = .round
    pine.setStroke()
    arrow.stroke()
    pine.setFill()
    NSBezierPath(ovalIn: NSRect(x: 271, y: 158, width: 12, height: 12)).fill()

    // The outer window height includes the title bar. Keep all copy above y=410.
    panel(NSRect(x: 28, y: 290, width: 604, height: 124), radius: 17,
          color: NSColor(srgbRed: 0.90, green: 0.93, blue: 0.90, alpha: 1))
    text("If macOS can’t verify Arbor", at: 52, 313, size: 16, weight: .semibold)
    text("Arbor isn’t notarized by Apple. Continue only if you trust this download.",
         at: 52, 335, size: 13.5, color: muted)
    for (index, step) in [
        "Open System Settings → Privacy & Security.",
        "Scroll down to Arbor, click Open Anyway, then confirm."
    ].enumerated() {
        let y = CGFloat(365 + 26 * index)
        pine.setFill()
        NSBezierPath(ovalIn: NSRect(x: 52, y: y - 9, width: 18, height: 18)).fill()
        text(String(index + 1), at: 61, y, size: 11, weight: .bold, color: .white, centered: true)
        text(step, at: 80, y, size: 14, weight: .medium)
    }
}

let images = [1, 2].map { scale -> NSBitmapImageRep in
    let image = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(window.width) * scale,
        pixelsHigh: Int(window.height) * scale, bitsPerSample: 8, samplesPerPixel: 4,
        hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let context = NSGraphicsContext(bitmapImageRep: image)!.cgContext
    context.translateBy(x: 0, y: CGFloat(image.pixelsHigh))
    context.scaleBy(x: CGFloat(scale), y: -CGFloat(scale))
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: true)
    drawGuide()
    NSGraphicsContext.restoreGraphicsState()
    image.size = window
    return image
}
let background = NSImage(size: window)
background.addRepresentations(images)
let tiff = background.tiffRepresentation(using: .lzw, factor: 1)!
try tiff.write(to: directory.appendingPathComponent("background.tiff"), options: .atomic)
