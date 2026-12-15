// Gera o .iconset do aplicativo a partir de icons/icon.svg (com a margem padrão dos ícones do macOS)
// Uso: swift mac/gerar_icone.swift icons/icon.svg saida.iconset
import AppKit
let a = CommandLine.arguments
let svg = NSImage(contentsOf: URL(fileURLWithPath: a[1]))!
try! FileManager.default.createDirectory(atPath: a[2], withIntermediateDirectories: true)
for base in [16, 32, 128, 256, 512] { for escala in [1, 2] {
  let px = base * escala, m = CGFloat(px) * 100 / 1024
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  svg.draw(in: NSRect(x: m, y: m, width: CGFloat(px) - 2 * m, height: CGFloat(px) - 2 * m))
  NSGraphicsContext.restoreGraphicsState()
  let nome = "icon_\(base)x\(base)" + (escala == 2 ? "@2x" : "") + ".png"
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[2] + "/" + nome))
} }
