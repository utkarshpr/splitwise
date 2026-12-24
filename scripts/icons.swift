// Draws the rupee app icon and iPhone launch image. Run: xcrun swift scripts/icons.swift
import AppKit

let bg = [NSColor(srgbRed: 0.10, green: 0.10, blue: 0.11, alpha: 1), NSColor(srgbRed: 0.04, green: 0.04, blue: 0.05, alpha: 1)]
let gold = [NSColor(srgbRed: 0.95, green: 0.85, blue: 0.58, alpha: 1), NSColor(srgbRed: 0.72, green: 0.56, blue: 0.24, alpha: 1)]

func rupee(_ ctx: CGContext, centre: CGPoint, size: CGFloat) {
    let text = NSAttributedString(string: "₹", attributes: [.font: NSFont.systemFont(ofSize: size, weight: .semibold)])
    let line = CTLineCreateWithAttributedString(text)
    let box = CTLineGetBoundsWithOptions(line, .useGlyphPathBounds)
    ctx.saveGState()
    ctx.setTextDrawingMode(.clip)
    ctx.textPosition = CGPoint(x: centre.x - box.midX, y: centre.y - box.midY)
    CTLineDraw(line, ctx)
    let g = CGGradient(colorsSpace: nil, colors: gold.map { $0.cgColor } as CFArray, locations: nil)!
    ctx.drawLinearGradient(g, start: CGPoint(x: 0, y: centre.y + size * 0.36), end: CGPoint(x: 0, y: centre.y - size * 0.36), options: [])
    ctx.restoreGState()
}

func save(_ side: Int, _ path: String, draw: (CGContext, CGFloat) -> Void) {
    // No alpha channel: Apple rejects transparent app icons.
    let ctx = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0,
                        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    draw(ctx, CGFloat(side))
    let png = NSBitmapImageRep(cgImage: ctx.makeImage()!).representation(using: .png, properties: [:])!
    try! png.write(to: URL(fileURLWithPath: path))
}

func fill(_ ctx: CGContext, _ s: CGFloat) {
    let g = CGGradient(colorsSpace: nil, colors: bg.map { $0.cgColor } as CFArray, locations: nil)!
    ctx.drawLinearGradient(g, start: CGPoint(x: 0, y: s), end: CGPoint(x: s, y: 0), options: [])
}

let icon: (CGContext, CGFloat) -> Void = { ctx, s in fill(ctx, s); rupee(ctx, centre: CGPoint(x: s / 2, y: s / 2), size: s * 0.66) }
save(1024, "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png", draw: icon)
save(512, "public/icon-512.png", draw: icon)
save(192, "public/icon-192.png", draw: icon)

// Plain background with a small mark: the web animation starts from the same picture.
for name in ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"] {
    save(2732, "ios/App/App/Assets.xcassets/Splash.imageset/" + name) { ctx, s in
        ctx.setFillColor(bg[1].cgColor); ctx.fill(CGRect(x: 0, y: 0, width: s, height: s))
        rupee(ctx, centre: CGPoint(x: s / 2, y: s / 2), size: 230)
    }
}
