#!/usr/bin/env python3
"""
Extract, decrypt, and patch Cocos Creator 2.4.11 game assets from the original APK
into web-game/public/game/ for Web runtime execution.
"""

from __future__ import annotations

import gzip
import json
import os
import shutil
import struct
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APK_PATH = ROOT.parent / "5a9fe32a647afd9dc3c275845098bf2f-121044874.apk"
OUT_GAME_DIR = ROOT / "public" / "game"
XXTEA_KEYS = ["e5eead8b-6a29-4b", "7705064d-5c6e-4e"]


def _to_uint32_list(data: bytes, include_length: bool) -> list[int]:
    n = (len(data) + 3) // 4
    padded = data + b"\x00" * (n * 4 - len(data))
    v = list(struct.unpack(f"<{n}I", padded))
    if include_length:
        v.append(len(data))
    return v


def _to_bytes(v: list[int], include_length: bool) -> bytes | None:
    n = len(v) << 2
    if include_length:
        m = v[-1]
        n -= 4
        if m < n - 3 or m > n:
            return None
        n = m
    raw = struct.pack(f"<{len(v)}I", *v)
    return raw[:n]


def xxtea_decrypt(data: bytes, key: str) -> bytes | None:
    if not data:
        return data
    v = _to_uint32_list(data, False)
    k = _to_uint32_list(key.encode("utf-8")[:16].ljust(16, b"\x00"), False)
    n = len(v) - 1
    if n < 1:
        return data
    delta = 0x9E3779B9
    q = 6 + 52 // (n + 1)
    s = (q * delta) & 0xFFFFFFFF
    y = v[0]
    while s != 0:
        e = (s >> 2) & 3
        for p in range(n, 0, -1):
            z = v[p - 1]
            mx = (((z >> 5 ^ y << 2) + (y >> 3 ^ z << 4)) ^ ((s ^ y) + (k[(p & 3) ^ e] ^ z))) & 0xFFFFFFFF
            v[p] = (v[p] - mx) & 0xFFFFFFFF
            y = v[p]
        z = v[n]
        mx = (((z >> 5 ^ y << 2) + (y >> 3 ^ z << 4)) ^ ((s ^ y) + (k[(0 & 3) ^ e] ^ z))) & 0xFFFFFFFF
        v[0] = (v[0] - mx) & 0xFFFFFFFF
        y = v[0]
        s = (s - delta) & 0xFFFFFFFF
    return _to_bytes(v, True)


def decrypt_jsc_bytes(raw: bytes, label: str) -> bytes:
    for key in XXTEA_KEYS:
        dec = xxtea_decrypt(raw, key)
        if dec is None:
            continue
        if dec[:2] == b"\x1f\x8b":
            try:
                dec = gzip.decompress(dec)
            except Exception:
                continue
        try:
            text = dec.decode("utf-8")
            if any(tok in text[:600] for tok in ("window", "function", "var ", "cc.", "!function", "(function", "use strict")):
                return dec
        except UnicodeDecodeError:
            continue
    raise RuntimeError(f"Failed to decrypt {label}")


def replace_exact(content: str, target: str, replacement: str, label: str) -> str:
    count = content.count(target)
    if count != 1:
        raise RuntimeError(f"Patch '{label}' expected 1 match, found {count}")
    return content.replace(target, replacement, 1)


def decode_cocos_uuid(u: str) -> str:
    if len(u) != 22:
        return u
    b64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    prefix = u[:2]
    hex_chars = []
    for i in range(2, 22, 2):
        lhs = b64.index(u[i])
        rhs = b64.index(u[i + 1])
        hex_chars.append(f"{lhs >> 2:x}")
        hex_chars.append(f"{((lhs & 3) << 2) | (rhs >> 4):x}")
        hex_chars.append(f"{rhs & 0xF:x}")
    s = prefix + "".join(hex_chars)
    return f"{s[0:8]}-{s[8:12]}-{s[12:16]}-{s[16:20]}-{s[20:32]}"


def main() -> None:
    if not APK_PATH.exists():
        print(f"ERROR: APK not found at {APK_PATH}", file=sys.stderr)
        sys.exit(1)

    print(f"[extract-apk] Source APK: {APK_PATH}")
    print(f"[extract-apk] Output dir: {OUT_GAME_DIR}")

    # Preserve cocos2d-js-min.js and main.js if already present
    assets_out = OUT_GAME_DIR / "assets"
    src_out = OUT_GAME_DIR / "src"
    configs_out = OUT_GAME_DIR / "local-configs"
    for d in (assets_out, src_out, configs_out):
        if d.exists():
            shutil.rmtree(d)
        d.mkdir(parents=True, exist_ok=True)

    extracted_files = 0
    decrypted_files = 0

    with zipfile.ZipFile(APK_PATH, "r") as zf:
        for info in zf.infolist():
            name = info.filename
            if info.is_dir():
                continue

            # Extract assets/assets/* -> public/game/assets/*
            if name.startswith("assets/assets/"):
                rel = name[len("assets/assets/"):]
                dst = assets_out / rel
            # Extract assets/src/* -> public/game/src/* (skip cocos2d-jsb.jsc)
            elif name.startswith("assets/src/"):
                rel = name[len("assets/src/"):]
                if rel == "cocos2d-jsb.jsc":
                    continue
                dst = src_out / rel
            else:
                continue

            dst.parent.mkdir(parents=True, exist_ok=True)
            data = zf.read(info)

            if dst.suffix == ".jsc":
                js_data = decrypt_jsc_bytes(data, name)
                js_dst = dst.with_suffix(".js")
                js_dst.write_bytes(js_data)
                decrypted_files += 1
                print(f"  decrypted: {name} -> {js_dst.relative_to(OUT_GAME_DIR)} ({len(js_data):,} bytes)")
            else:
                dst.write_bytes(data)
                extracted_files += 1

    print(f"[extract-apk] Extracted {extracted_files} static files, decrypted {decrypted_files} scripts.")

    # 1. Mark bundle config.json files as unencrypted
    for bundle in ("internal", "main", "resources"):
        cfg_path = assets_out / bundle / "config.json"
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        cfg["encrypted"] = False
        cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"  updated {bundle}/config.json (encrypted=false)")

    # 2. Extract readable local JSON configs for LocalMockBackend
    res_cfg = json.loads((assets_out / "resources" / "config.json").read_text(encoding="utf-8"))
    uuids = res_cfg["uuids"]
    for idx_str, val in res_cfg["paths"].items():
        p = val[0]
        if p in ("JsonConfig/game_config", "JsonConfig/task_config", "JsonConfig/fake_config"):
            full_u = decode_cocos_uuid(uuids[int(idx_str)])
            imp_path = assets_out / "resources" / "import" / full_u[:2] / f"{full_u}.json"
            raw_asset = json.loads(imp_path.read_text(encoding="utf-8"))
            payload = raw_asset[5][0][2]
            short_name = p.split("/")[-1]
            out_cfg = configs_out / f"{short_name}.json"
            out_cfg.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"  exported local config: {out_cfg.relative_to(OUT_GAME_DIR)}")

    # 3. Patch src/settings.js for Web platform
    settings_path = src_out / "settings.js"
    settings_js = settings_path.read_text(encoding="utf-8")
    settings_js = replace_exact(
        settings_js,
        'platform:"android"',
        'platform:"web-mobile"',
        "settings.platform",
    )
    settings_path.write_text(settings_js, encoding="utf-8")
    print("  patched src/settings.js (platform=web-mobile)")

    # 4. Patch assets/resources/index.js: disable native-only MultTextures on Web
    res_index_path = assets_out / "resources" / "index.js"
    res_index_js = res_index_path.read_text(encoding="utf-8")
    res_index_js = replace_exact(
        res_index_js,
        "cc.game.on(cc.game.EVENT_GAME_INITED, function() {\ns();\nh();\nM();\nD();\ng();\n});",
        "cc.game.on(cc.game.EVENT_GAME_INITED, function() {\nif (!cc.sys.isNative) return;\ns();\nh();\nM();\nD();\ng();\n});",
        "resources.MultTextures.nativeGuard",
    )
    res_index_path.write_text(res_index_js, encoding="utf-8")
    print("  patched assets/resources/index.js (disabled JSB-only MultTextures on Web)")

    # 5. Patch assets/main/index.js for Web SDK bridge + Backend adapter + Ad timeout
    main_index_path = assets_out / "main" / "index.js"
    main_js = main_index_path.read_text(encoding="utf-8")

    # 5a. NativeUtils.callNative -> DuckGameSDK.bridge
    main_js = replace_exact(
        main_js,
        "if (cc.sys.isBrowser) return JSON.stringify(e);",
        "if (cc.sys.isBrowser) return (window.DuckGameSDK && window.DuckGameSDK.bridge) ? window.DuckGameSDK.bridge.callNative(e) : JSON.stringify(e);",
        "NativeUtils.callNative",
    )

    # 5b. NativeUtils.callNativeAsync -> DuckGameSDK.bridge
    main_js = replace_exact(
        main_js,
        'u.NativeConsts.isAndroid ? jsb.reflection.callStaticMethod(u.NativeConsts.NativeClassPath, u.NativeConsts.callNativeAsync, "(Ljava/lang/String;Ljava/lang/String;)V", e.func, JSON.stringify(e.params)) : u.NativeConsts.isIOS && jsb.reflection.callStaticMethod(u.NativeConsts.NativeClassPath, u.NativeConsts.callNativeAsync, JSON.stringify(e));',
        'cc.sys.isBrowser ? (window.DuckGameSDK && window.DuckGameSDK.bridge && window.DuckGameSDK.bridge.callNativeAsync(e)) : u.NativeConsts.isAndroid ? jsb.reflection.callStaticMethod(u.NativeConsts.NativeClassPath, u.NativeConsts.callNativeAsync, "(Ljava/lang/String;Ljava/lang/String;)V", e.func, JSON.stringify(e.params)) : u.NativeConsts.isIOS && jsb.reflection.callStaticMethod(u.NativeConsts.NativeClassPath, u.NativeConsts.callNativeAsync, JSON.stringify(e));',
        "NativeUtils.callNativeAsync",
    )

    # 5c. NativeUtils.callNativeWithCallbackAsync -> DuckGameSDK.bridge
    main_js = replace_exact(
        main_js,
        'cc.sys.isBrowser ? this.nativeCallbackJs(JSON.stringify(e)) : u.NativeConsts.isAndroid ?',
        'cc.sys.isBrowser ? (window.DuckGameSDK && window.DuckGameSDK.bridge ? window.DuckGameSDK.bridge.callNativeWithCallbackAsync(e, this.nativeCallbackJs.bind(this)) : this.nativeCallbackJs(JSON.stringify(e))) : u.NativeConsts.isAndroid ?',
        "NativeUtils.callNativeWithCallbackAsync",
    )

    # 5d. HttpHeaderMessage.nativeHeaderDataCall -> allow Web AuthSDK session injection
    main_js = replace_exact(
        main_js,
        "t.prototype.nativeHeaderDataCall = function(e) {\nif (!cc.sys.isBrowser && e) {",
        "t.prototype.nativeHeaderDataCall = function(e) {\nif (e) {",
        "HttpHeaderMessage.nativeHeaderDataCall",
    )

    # 5e. GameUtils.showRewardVideo -> prevent 5s timeout from cancelling Web overlay ads
    main_js = replace_exact(
        main_js,
        "cc.director.getScheduler().schedule(this._adStartTimeoutCb, this, 0, 0, 5, !1);",
        "cc.director.getScheduler().schedule(this._adStartTimeoutCb, this, 0, 0, cc.sys.isBrowser ? 300 : 5, !1);",
        "GameUtils.showRewardVideo.timeout",
    )

    # 5f. HttpHelper.httpGet -> Backend Adapter hook
    main_js = replace_exact(
        main_js,
        "t.prototype.httpGet = function(e, t, o, n, a) {\nvar i = this;",
        "t.prototype.httpGet = function(e, t, o, n, a) {\nif (window.DuckGameSDK && window.DuckGameSDK.backend && window.DuckGameSDK.backend.shouldIntercept(e)) {\nwindow.DuckGameSDK.backend.handleRequest('GET', e, null).then(function(res){ t && t(res); }, function(err){ o && o(String(err)); });\nreturn;\n}\nvar i = this;",
        "HttpHelper.httpGet",
    )

    # 5g. HttpHelper.httpPostByJson -> Backend Adapter hook
    main_js = replace_exact(
        main_js,
        "t.prototype.httpPostByJson = function(e, t, o, n) {\nvoid 0 === n && (n = null);",
        "t.prototype.httpPostByJson = function(e, t, o, n) {\nvoid 0 === n && (n = null);\nif (window.DuckGameSDK && window.DuckGameSDK.backend && window.DuckGameSDK.backend.shouldIntercept(e)) {\nwindow.DuckGameSDK.backend.handleRequest('POST', e, t).then(function(res){ o && o(res); }, function(err){ n && n(String(err)); });\nreturn;\n}",
        "HttpHelper.httpPostByJson",
    )

    # 5h. HttpHelper.httpPostForm -> Backend Adapter hook
    main_js = replace_exact(
        main_js,
        "t.prototype.httpPostForm = function(e, t, o, n) {\nvoid 0 === n && (n = null);",
        "t.prototype.httpPostForm = function(e, t, o, n) {\nvoid 0 === n && (n = null);\nif (window.DuckGameSDK && window.DuckGameSDK.backend && window.DuckGameSDK.backend.shouldIntercept(e)) {\nwindow.DuckGameSDK.backend.handleRequest('POST', e, t).then(function(res){ o && o(res); }, function(err){ n && n(String(err)); });\nreturn;\n}",
        "HttpHelper.httpPostForm",
    )

    # 5i. AbstractRequestServerManager.registerAccessKey -> Backend Adapter hook
    main_js = replace_exact(
        main_js,
        'e.prototype.registerAccessKey = function(e) {\nvar t = this.getServerUrl() + y.ServerAPIURL.get_accessKey;\nt += "?appId=" + g.ProductInfo.appId + "&pkgId=" + g.ProductInfo.pkgId;',
        'e.prototype.registerAccessKey = function(e) {\nvar t = this.getServerUrl() + y.ServerAPIURL.get_accessKey;\nt += "?appId=" + g.ProductInfo.appId + "&pkgId=" + g.ProductInfo.pkgId;\nif (window.DuckGameSDK && window.DuckGameSDK.backend && window.DuckGameSDK.backend.shouldIntercept(t)) {\nwindow.DuckGameSDK.backend.handleRequest("GET", t, null).then(function(res){ if (res && res.result && res.result.accessKey) { e && e(res.result.accessKey); } });\nreturn;\n}',
        "AbstractRequestServerManager.registerAccessKey",
    )

    # 5j. GameDataConfig.loadOrRequestConfigData -> accept plain object or AES string cleanly
    main_js = replace_exact(
        main_js,
        'd.default.getInstance().requestGameConfigData(function(t) {\nvar a = c.default.decrypt(t), i = JSON.parse(a);',
        'd.default.getInstance().requestGameConfigData(function(t) {\nvar i = typeof t === "string" ? JSON.parse(c.default.decrypt(t) || t) : t;',
        "GameDataConfig.loadOrRequestConfigData",
    )

    # 5k. RequestServerManager.requestSyncData -> allow local mock backend sync on Web
    main_js = replace_exact(
        main_js,
        'if (p.default.getInstance().getIsVideoBranch()) null == t || t(); else if (cc.sys.isBrowser) null == t || t(); else {',
        'if (p.default.getInstance().getIsVideoBranch()) null == t || t(); else if (cc.sys.isBrowser && !(window.DuckGameSDK && window.DuckGameSDK.backend && window.DuckGameSDK.backend.shouldIntercept(this.getServerUrl() + this.m_zhuanfa_path + y.ServerAPIURL.game_sync))) null == t || t(); else {',
        "RequestServerManager.requestSyncData",
    )

    main_index_path.write_text(main_js, encoding="utf-8")
    print("  patched assets/main/index.js (11 surgical Web hooks applied)")
    print("[extract-apk] Done!")


if __name__ == "__main__":
    main()
