// 沿用定稿命書的頁框、書脊、題聯與五行字色，個別圖文由受保護輸入提供。
export const paper = `:root{--ink:#7a2320;--zhu:#b8372b;--pine:#7a2320;--dai:#2e4a55;--gold:#b89a5a;}

@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { font-family: "Noto Serif CJK TC", "Source Han Serif TC", serif; color: #33262a; font-size: 10.4pt; line-height: 1.78; }
.page { width: 210mm; height: 297mm; position: relative; overflow: hidden; page-break-after: always;
  background: linear-gradient(180deg, #fcf7f4 0%, #f5e9e4 100%); }
.band { position: absolute; left: 0; top: 0; bottom: 0; width: 5mm; background: linear-gradient(180deg, var(--ink), var(--gold)); }
.frame { position: absolute; left: 12mm; right: 8mm; top: 8mm; bottom: 8mm; border: .4pt solid #d9cfbd; pointer-events: none; }
.seal { position: absolute; right: 13mm; bottom: 12.5mm; width: 13mm; height: 13mm; opacity: .18; z-index: 0; }
header { position: absolute; left: 20mm; right: 16mm; top: 16mm; height: 13mm; display: flex; align-items: baseline; border-bottom: .5pt solid #d9cfbd; }
header .rn { color: var(--zhu); font-size: 9pt; width: 9mm; }
header h1 { font-size: 19pt; font-weight: 600; color: var(--ink); letter-spacing: 2pt; flex: 1; }
header .en { font-size: 6.5pt; letter-spacing: 2.4pt; color: #9aa0ad; font-family: "Noto Serif CJK TC"; }
.body { position: absolute; left: 20mm; right: 16mm; top: 34mm; bottom: 24mm; z-index: 1; }
footer { position: absolute; left: 20mm; right: 16mm; bottom: 13mm; display: flex; justify-content: space-between; font-size: 7pt; color: #9a9fac; letter-spacing: 1.5pt; z-index: 1; }
footer > span:last-child { margin-right: 16mm; }
p { margin: 0 0 2.6mm; text-align: justify; }
p.lead { font-size: 11pt; margin-bottom: 3.2mm; }
p.tail { margin-top: 2.6mm; }
p.small { font-size: 8pt; color: #7f8594; }
.hl { background: linear-gradient(180deg, transparent 80%, rgba(208,138,94,.42) 80%, rgba(208,138,94,.42) 96%, transparent 96%); padding: 0 .5pt; color: var(--ink); }
.sub { font-size: 8.6pt; color: var(--ink); letter-spacing: 3pt; margin: 3mm 0 1.6mm; font-weight: 600; }
.sub em { font-style: normal; letter-spacing: .6pt; color: #a3a8b4; font-weight: 400; margin-left: 2mm; font-size: 7.6pt; }
.dedi .dd-hp { position: absolute; left: 0; right: 0; top: 34mm; text-align: center; font-size: 22pt; letter-spacing: 10pt; text-indent: 10pt; color: #b8372b; font-weight: 600; }
.dedi .dd-col { position: absolute; top: 62mm; writing-mode: vertical-rl; font-size: 22pt; letter-spacing: 6pt; color: #b8372b; font-weight: 600; padding: 5mm 3mm; border: .6pt solid #c9a96a; background: rgba(184,55,43,.04); }
.dedi .dd-r { right: 22mm; } .dedi .dd-l { left: 22mm; }
.dedi .dd-sign { position: absolute; left: 0; right: 0; top: 222mm; text-align: center; font-size: 15pt; letter-spacing: 6pt; text-indent: 6pt; color: #5a4a3a; }
.dedi .dd { position: absolute; left: 50mm; right: 50mm; top: 0; bottom: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.dedi .dd2 { font-size: 44pt; letter-spacing: 10pt; font-weight: 600; color: #2f5d50; text-indent: 10pt; }
.dedi .dd3 { margin-top: 10mm; font-size: 10pt; letter-spacing: 1.6pt; line-height: 2; color: #7a5a4a; text-align: center; }
.cover2{background:#0b0f24;color:#f6ead2;}
.cover2 .cv2-img{position:absolute;left:0;top:0;width:210mm;height:297mm;object-fit:cover;display:block;}
.cover2 .cv2-top{position:absolute;left:0;right:0;top:0;height:92mm;background:linear-gradient(180deg,rgba(6,10,30,.62) 0%,rgba(6,10,30,.38) 58%,rgba(6,10,30,0) 100%);}
.cover2 .cv2-bot{position:absolute;left:0;right:0;bottom:0;height:24mm;background:linear-gradient(0deg,rgba(14,6,4,.9) 0%,rgba(14,6,4,.74) 55%,rgba(14,6,4,0) 100%);}
.cover2 .cv2-frame{position:absolute;left:5mm;right:5mm;top:5mm;bottom:5mm;border:.5pt solid rgba(233,201,138,.55);}
.cover2 .cv-k{position:absolute;left:0;right:0;top:15mm;text-align:center;font-size:7.6pt;letter-spacing:3pt;color:#e9c98a;}
.cover2 .cv-t{position:absolute;left:0;right:0;top:22mm;text-align:center;font-size:36pt;letter-spacing:8pt;text-indent:8pt;font-weight:700;color:#fbe7b6;white-space:nowrap;text-shadow:0 .4mm 2.4mm rgba(0,0,0,.75);}
.cover2 .cv-ss{position:absolute;left:0;right:0;top:44.5mm;text-align:center;font-size:13pt;letter-spacing:6pt;text-indent:6pt;color:#ffd98a;font-weight:600;text-shadow:0 .3mm 1.6mm rgba(0,0,0,.8);}
.cover2 .cv-sx{position:absolute;left:0;right:0;top:53mm;text-align:center;font-size:8.2pt;letter-spacing:1.8pt;color:#f3e3c3;text-shadow:0 .2mm 1.2mm rgba(0,0,0,.85);}
.cover2 .cv-who{position:absolute;left:0;right:0;top:65mm;text-align:center;font-size:15pt;letter-spacing:6pt;text-indent:6pt;color:#fbe7b6;font-weight:600;text-shadow:0 .3mm 1.6mm rgba(0,0,0,.8);}
.cover2 .cv-who span{font-size:7.4pt;letter-spacing:3pt;color:#e9c98a;font-weight:400;margin-right:4mm;vertical-align:2pt;}
.cover2 .cv-meta{position:absolute;left:11mm;right:11mm;top:auto;bottom:7mm;border-top:0;padding-top:0;font-size:6.6pt;line-height:1.66;color:#f3e6cf;text-shadow:0 .2mm 1mm rgba(0,0,0,.9);}
.cover2 .cv-meta b{font-weight:500;letter-spacing:2pt;margin-right:3mm;color:#e9c98a;}
.cover2 .cv-meta .wxD{font-size:8pt;font-weight:700;}
.wx-mu{color:#2e8b57;font-weight:600} .onD .wx-mu, th .wx-mu, .wxD.wx-mu{color:#8fe3a8}
.wx-huo{color:#c8281e;font-weight:600} .onD .wx-huo, th .wx-huo, .wxD.wx-huo{color:#ff8a75}
.wx-tu{color:#b07d2b;font-weight:600} .onD .wx-tu, th .wx-tu, .wxD.wx-tu{color:#f2c765}
.wx-jin{color:#8a9099;font-weight:600} .onD .wx-jin, th .wx-jin, .wxD.wx-jin{color:#ffffff}
.wx-shui{color:#1f6fb5;font-weight:600} .onD .wx-shui, th .wx-shui, .wxD.wx-shui{color:#8ccaff}`;
