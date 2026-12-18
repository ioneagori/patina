<img src="assets/Patina.iconset/icon_128x128.png" alt="" width="88">

# Patina

음악의 리듬과 앨범 색을 입자로 그리는 오픈소스 비주얼라이저입니다. 왼쪽 위 점 아이콘을 눌러 15가지 형태, 다크 모드, 커버 그라데이션과 입자 겹침 효과를 바꿀 수 있습니다.

Patina is a music visualizer for macOS, Windows and the web. It uses Web Audio, WebGL 2 and a CPU fallback. Choose a song, a local sound study or your microphone to get started.

## 다운로드 · Downloads

| 운영체제 | 파일 | 실행 |
| --- | --- | --- |
| macOS 13 이상 · Apple Silicon 및 Intel | [Universal PKG](https://github.com/ioneagori/patina/releases/latest/download/Patina-macOS-universal.pkg) | 설치 후 응용 프로그램에서 Patina 열기 |
| Windows 11 x64 | [MSI](https://github.com/ioneagori/patina/releases/latest/download/Patina-Windows-x64.msi) | 설치 후 시작 메뉴나 바탕화면에서 열기 |
| Windows 11 x64 휴대용 | [ZIP](https://github.com/ioneagori/patina/releases/latest/download/Patina-Windows-x64.zip) | 압축을 모두 풀고 Patina.exe 실행 |

[릴리스와 SHA-256 체크섬](https://github.com/ioneagori/patina/releases/latest)

Windows requires Microsoft Edge WebView2 Runtime. These packages have no publisher certificate. The Mac app is ad-hoc signed, without Apple notarization. macOS or Windows may warn or block installation. 맥은 Apple 공증을 받지 않았고 윈도우도 배포자 서명이 없습니다. 운영체제의 보안 설정에 따라 설치가 차단될 수 있습니다.

## 처음 사용하기

- 하단 돋보기에서 **Files**를 눌러 음악 파일이나 내장 샘플을 선택하세요. **Search covers**는 제목과 아티스트로 앨범 커버를 찾습니다.
- **Music Link**에 공개 YouTube, YouTube Music 또는 SoundCloud 링크를 넣고 플레이어를 불러온 뒤 재생하세요. 서비스의 임베드 허용 여부에 따라 재생이 제한됩니다.
- 하단 **Playlist** 버튼으로 현재 목록을 펼치고 **Add track**으로 곡이나 공개 재생목록을 추가하세요. YouTube 동영상 링크는 한 줄에 하나씩 최대 50개까지 붙여 넣을 수 있습니다. 항목을 끌거나 **Edit**에서 이동하고 삭제하세요. 변경 사항은 지금 열린 Patina에만 적용되며 원본 목록에 저장되지 않습니다.
- 재생이 제한된 곡은 건너뜁니다. 자동 재생이 차단되면 재생 버튼을 눌러 주세요. 공개 목록도 YouTube에서 제공하는 범위까지 표시하며, 개인 맞춤 믹스나 가져올 수 없는 목록은 링크에 포함된 곡만 열릴 수 있습니다. 제목과 재생 시간은 정보가 확인되면 표시됩니다.
- **Music Link → Follow audio & BPM**을 켜고 재생하세요. Windows에서는 앱에서 재생되는 소리를 분석합니다. macOS는 화면 및 시스템 오디오 기록 권한이 필요할 수 있고, 지원 브라우저에서는 화면을 공유할 때 Patina 탭을 고르고 탭 오디오를 켜야 합니다. 보호된 음원은 분석이 제한될 수 있습니다.
- 다른 앱에서 나오는 소리는 **Computer Audio**를 직접 선택하고 허용하면 분석합니다. 다른 앱의 알림도 포함됩니다. 다시 눌러 중지하세요. 마이크는 별도 선택입니다. 화면이나 음원을 녹화해 저장하거나 서버로 보내지 않습니다.
- **Live**는 수신된 신호의 파형과 음역별 강도에 반응합니다. 반복되는 박자가 잡히면 추정 BPM을 표시합니다. 곡에 따라 절반 또는 두 배로 추정할 수 있습니다. **Motion preview**는 재생 시간에 기반한 모션입니다.
- 자동으로 건너뛸 때 재생을 시작하지 못한 곡은 약 10초, 재생 중 버퍼링은 약 12초를 기다립니다. 일시 정지, 오프라인, 자동 재생 차단은 직접 재생을 재개하세요.
- 기본 겹침 효과는 Overlay 55%입니다. 운영체제에서 동작 줄이기를 사용하는 경우 하단 모션 버튼으로 움직임을 시작하세요.

재생하거나 마이크·컴퓨터 오디오를 듣는 동안, 또는 그래픽 미리보기가 움직이는 동안 화면이 자동으로 꺼지지 않도록 요청합니다. 창을 최소화하거나 탭을 전환하면 요청을 해제합니다. 기기의 전원 설정은 바뀌지 않습니다. 웹과 이전 설치판에서는 브라우저 지원과 절전 정책에 따라 제한될 수 있습니다. 운영체제의 화면 유지 기능을 직접 사용하는 설치판은 1.29.2부터입니다.

## 데이터와 권한 · Privacy

마이크를 켜면 창을 최소화하거나 탭을 바꿔도 연결을 유지합니다. 마이크 버튼을 다시 누르거나 정지 버튼으로 종료하세요. 연결이 끊기면 화면이 보이고 권한이 확인될 때만 재연결을 시도합니다.

Music Link에서 추출한 색상과 비율은 현재 기기의 앱 또는 브라우저에 최대 32세트까지 저장해 마이크 색 조합에 활용합니다. 이 기능에는 음성, 이미지, 곡 제목이나 링크를 저장하지 않습니다.

마이크와 음악 파일의 분석은 기기 안에서 진행합니다. 직접 등록한 곡의 특징, 곡 정보, 색상, 작은 커버는 로컬 저장소에 남습니다. 온라인 링크 재생과 커버 검색 과정에서 해당 서비스에 링크 또는 곡 정보가 전달될 수 있습니다. 맥 앱의 로컬 서버는 127.0.0.1 포트 48716에서 앱과 함께 배포한 정적 파일만 제공합니다.

Audio analysis runs locally. Online players and cover lookup contact YouTube, SoundCloud, MusicBrainz or Cover Art Archive. Use built-in studies or local audio for offline playback.

## 자동 업데이트 · Automatic updates

1.28 이하에서는 새 버전을 한 번 설치해야 합니다. 1.29부터 무료 Windows 설치판과 ZIP, Mac 앱은 실행할 때 GitHub의 최신 공개 릴리스에서 Patina-live-v1.json을 확인합니다. 요청에 재생 기록이나 음원을 포함하지 않습니다. GitHub는 접속 IP 등 일반적인 네트워크 정보를 받을 수 있습니다. 서명이 유효한 최신 화면, 시각화, 재생 로직은 다음 실행부터 적용됩니다. 오프라인에서는 마지막으로 검증한 버전 또는 내장 버전을 사용합니다. 운영체제 연동과 앱 실행 파일이 바뀌면 새 설치가 필요합니다.

The native shell checks the public release channel at launch. It accepts only newer RSA-SHA256 signed UI bundles. It does not run downloaded installers or elevate permissions. The native shell version in the OS stays the same. If you fork this project, use your own channel and verifier before distributing. A fork that retains the original channel and verifier will receive Patina updates.

For releases, keep web and windows/overrides in sync, bump the semantic version in Info.plist and update the native build floors in both Updates files (major × 1000000 + minor × 1000 + patch). Build both packages. Run ./Sign-Update.ps1 with PowerShell 7 on the original signing machine and attach dist/Patina-live-v1.json to the corresponding release. The signing key stays in Windows CSP. The public verifier cannot sign a release. Changing the signing key requires redistributing the shell.

## Build

- Web · Run `python -m http.server 8080 --bind 127.0.0.1 --directory web` and open http://127.0.0.1:8080. Use HTTPS for remote deployment.
- macOS · With Xcode command line tools, run `bash macos/build.sh --test` on a Mac with an active graphical session. The build compiles both architectures, verifies the app signature, loads the search form and 15 patterns in WebKit, and checks the package payload.
- Windows · With PowerShell 7, .NET Framework 4.x and Python 3.10 x64, run `./windows/build.ps1`. It downloads the pinned Microsoft WebView2 SDK from NuGet. Alternatively pass `-RuntimeDir` with the two managed assemblies, x64 loader, LICENSE.txt and NOTICE.txt from the SDK. Windows replaces three web files with the versions in `windows/overrides` to connect its own audio capture.
- Installers are written to `dist/`. To regenerate the icon assets run `node assets/icons.mjs`. Run `node tests/smoke.mjs` from the repository root for search and blending checks. Use Node.js 22.18 or later.

## License

Original Patina code is available under the [MIT License](LICENSE). The [simplex-noise implementation](web/simplex-noise.js) retains its copyright and MIT license. The Windows loopback implementation references [Microsoft Windows classic samples](licenses/Windows-classic-samples-LICENSE.txt). WebView2 binaries are distributed with their Microsoft license and notices in the Windows package. Music, cover art and third-party services remain subject to their respective rights and terms.
