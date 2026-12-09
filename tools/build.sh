#!/usr/bin/env bash
# 使い方: tools/build.sh /path/to/DigikarScaler.pem   （要: npm i -g crx3）
set -euo pipefail
cd "$(dirname "$0")/.."
PEM="${1:?pem のパスを指定}"
VER=$(python3 -c "import json;print(json.load(open('src/manifest.json'))['version'])")
ID=$(openssl rsa -in "$PEM" -pubout -outform DER 2>/dev/null | sha256sum | cut -c1-32 | tr '0-9a-f' 'a-p')
crx3 -p "$PEM" -o dist/DigikarScaler.crx src
cat > dist/update.xml <<EOF
<?xml version='1.0' encoding='UTF-8'?>
<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>
  <app appid='$ID'>
    <updatecheck codebase='https://raw.githubusercontent.com/kiwiman0706-beep/digikar.scaler/main/dist/DigikarScaler.crx' version='$VER' />
  </app>
</gupdate>
EOF
echo "built v$VER  id=$ID"
