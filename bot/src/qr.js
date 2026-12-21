import QRCode from "qrcode";
export function personalLink(name, code) {
  return "https://t.me/" + name + "?start=" + code;
}
export function qr(link, width = 900) {
  return QRCode.toBuffer(link, {
    width,
    margin: 4,
    errorCorrectionLevel: "M",
    color: { dark: "#151431", light: "#ffffff" },
  });
}
