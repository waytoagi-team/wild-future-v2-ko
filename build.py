#!/usr/bin/env python3
"""把 src/ 拼成一个自包含的 index.html：脚本、logo、二维码全部内嵌，双击即可放映。

用法：python3 build.py
"""
import base64
import pathlib
import re
import shutil
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
ASSETS = SRC / "assets"
LOGO = ROOT.parent / "brand" / "waytoagi-logo"
SITE = "https://www.waytoagi.com/en"


def asset_path(rel_asset, rel_brand):
    p = ASSETS / rel_asset
    if p.exists():
        return p
    return LOGO / rel_brand


def uri(path, mime="image/svg+xml"):
    return "data:%s;base64,%s" % (mime, base64.b64encode(pathlib.Path(path).read_bytes()).decode())


def qr_uri(url, fg, bg):
    """用本机 qrencode 生成二维码；没有时优先回退到 src/assets/qr-waytoagi.svg。"""
    try:
        svg = subprocess.run(
            ["qrencode", "-t", "SVG", "-m", "2", "-l", "M", "--foreground=" + fg, "--background=" + bg, "-o", "-", url],
            check=True, capture_output=True,
        ).stdout
        return "data:image/svg+xml;base64," + base64.b64encode(svg).decode()
    except Exception as err:  # noqa: BLE001
        fallback = ASSETS / "qr-waytoagi.svg"
        if fallback.exists():
            return uri(fallback)
        print("! 二维码未生成：", err)
        return ""


def main():
    files = sorted((SRC / "js").glob("*.js"))
    js = "\n".join(p.read_text(encoding="utf-8") for p in files)
    shell = (SRC / "shell.html").read_text(encoding="utf-8")
    loc = js.count("\n") + shell.count("\n") + 2
    tokens = {
        "ICON": uri(asset_path("icon-darktile.svg", "icon-darktile.svg")),
        "LOGO_EN_DARK": uri(asset_path("logo-en-darkbg.svg", "trimmed/logo-en-darkbg.svg")),
        "LOGO_EN_LIGHT": uri(asset_path("logo-en-lightbg.svg", "trimmed/logo-en-lightbg.svg")),
        "LOGO_EN_LIGHT_DARKICON": uri(asset_path("logo-en-lightbg-darkicon.svg", "trimmed/logo-en-lightbg-darkicon.svg")),
        "QR": qr_uri(SITE, "0B0C10", "FFFFFF"),
        "LOC": "{:,}".format(loc),
    }
    html = shell.replace("%%JS%%", js)
    for key, val in tokens.items():
        html = html.replace("%%" + key + "%%", val)
    left = sorted(set(re.findall(r"%%[A-Z_]+%%", html)))
    if left:
        print("! 还有没替换的占位符：", left)
    out = ROOT / "index.html"
    out.write_text(html, encoding="utf-8")
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    shutil.copy2(out, dist / "index.html")
    audio_src = ROOT / "audio"
    audio_dst = dist / "audio"
    if audio_src.exists():
        if audio_dst.exists():
            shutil.rmtree(audio_dst)
        shutil.copytree(audio_src, audio_dst)
    print("built %s · %d 个源文件 · %s 行 · %.0f KB (synced to dist/)" % (out.name, len(files), tokens["LOC"], out.stat().st_size / 1024))


if __name__ == "__main__":
    main()
