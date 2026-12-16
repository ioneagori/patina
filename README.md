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
- **Live audio**는 실제 입력 신호를 분석합니다. **Motion preview**는 재생 시간에 맞춘 모션입니다. 웹과 맥에서 링크 재생만으로는 플레이어의 음파를 읽지 못합니다. 실제 음파를 이용하려면 음악 파일이나 마이크, 사용 가능한 오디오 입력을 선택하세요. 윈도우 앱은 자체 플레이어의 출력을 분석할 수 있습니다.
- 기본 겹침 효과는 Overlay 55%입니다. 운영체제에서 동작 줄이기를 사용하는 경우 하단 모션 버튼으로 움직임을 시작하세요.

## 데이터와 권한 · Privacy

마이크와 음악 파일의 분석은 기기 안에서 진행합니다. 직접 등록한 곡의 특징, 곡 정보, 색상, 작은 커버는 로컬 저장소에 남습니다. 온라인 링크 재생과 커버 검색 과정에서 해당 서비스에 링크 또는 곡 정보가 전달될 수 있습니다. 맥 앱의 로컬 서버는 127.0.0.1 포트 48716에서 앱과 함께 배포한 정적 파일만 제공합니다.

Audio analysis runs locally. Online players and cover lookup contact YouTube, SoundCloud, MusicBrainz or Cover Art Archive. Use built-in studies or local audio for offline playback.

## Build

- Web · Run `python -m http.server 8080 --bind 127.0.0.1 --directory web` and open http://127.0.0.1:8080. Use HTTPS for remote deployment.
- macOS · With Xcode command line tools, run `bash macos/build.sh --test` on a Mac with an active graphical session. The build compiles both architectures, verifies the app signature, loads the search form and 15 patterns in WebKit, and checks the package payload.
- Windows · With PowerShell 7, .NET Framework 4.x and Python 3.10 x64, run `./windows/build.ps1`. It downloads the pinned Microsoft WebView2 SDK from NuGet. Alternatively pass `-RuntimeDir` with the two managed assemblies, x64 loader, LICENSE.txt and NOTICE.txt from the SDK. Windows replaces three web files with the versions in `windows/overrides` to connect its own audio capture.
- Installers are written to `dist/`. To regenerate the icon assets run `node assets/icons.mjs`. Run `node tests/smoke.mjs` from the repository root for search and blending checks. Use Node.js 22.18 or later.

## License

Original Patina code is available under the [MIT License](LICENSE). The [simplex-noise implementation](web/simplex-noise.js) retains its copyright and MIT license. The Windows loopback implementation references [Microsoft Windows classic samples](licenses/Windows-classic-samples-LICENSE.txt). WebView2 binaries are distributed with their Microsoft license and notices in the Windows package. Music, cover art and third-party services remain subject to their respective rights and terms.
