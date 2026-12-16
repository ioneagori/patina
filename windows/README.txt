Patina  |  Windows 11 x64   1.28.0

왼쪽 위 점 심볼에서 Patterns를 열면 Focus, Overlay, Screen을 선택할 수 있습니다. 기본값은 Overlay 55%입니다. Intensity로 겹치는 입자의 효과를 조절하세요. 선택한 모드와 강도는 이 기기에 저장됩니다.

MSI 설치판은 설치 후 시작 메뉴나 바탕화면에서 Patina를 실행하세요. Windows 설정의 설치된 앱에서 제거할 수 있습니다. 휴대용 ZIP은 압축을 모두 푼 후 Patina.exe를 실행하세요. DLL과 app 폴더는 실행 파일 옆에 그대로 두세요. Microsoft Edge WebView2 런타임이 필요합니다. 이 빌드는 코드 서명되지 않았습니다.

실제 소리가 들리는 초반 약 2.6초 동안 음역별 에너지, 리듬과 음의 지속 시간을 분석해 아직 나오지 않은 형태 중 하나를 고릅니다. 자동 선택과 셔플은 15종을 한 번씩 돌며, 재실행해도 이 기기에 남은 순서를 이어갑니다. 직접 선택은 언제든 가능합니다. 재생하는 동안 곡에 맞춰 형태가 움직입니다. 왼쪽 위 점 아이콘에서 Patterns를 열어 원하는 형태를 선택하세요. Cover gradient는 커버에서 가장 많은 색을 배경에 은은하게 움직입니다. Dark mode는 함께 켤 수 있습니다. 하단 교차 화살표를 누르면 다른 형태로 바뀝니다.

Music Link를 누르고 유튜브 뮤직, 유튜브 또는 사운드클라우드의 공개 링크를 붙여넣으세요. Load player 다음에 하단 ▶를 누르세요. Live audio 표시는 이 앱의 실제 출력이 감지된 경우에 나타납니다. 음소거하거나 플레이어 음량을 0으로 내리면 입자가 아래로 사라집니다. 다른 앱의 소리는 분석하지 않습니다. 플레이어가 내보내는 광고나 안내음은 포함될 수 있습니다. 영상 삽입이나 출력 분석이 제한된 콘텐츠, 무음 구간에서는 재생이 안 되거나 No signal이 표시될 수 있습니다. Cover only는 영상 재생을 중단하고 커버를 남깁니다.

유튜브 공개 링크는 앨범 커버를 짧게 검색하고, 찾지 못하면 동영상 썸네일을 사용합니다. 커버가 다를 때는 하단 노래 제목을 클릭해 직접 선택하세요. 한 곡에서 색은 자동으로 재선택하지 않습니다. 하단 색에 마우스를 올리면 이미지 내 비율이 표시됩니다. 커버에서 추출한 최대 6개 색을 화면에 보이는 입자의 불투명도에 따라 비율대로 배정합니다. 재생 바 아래는 따로 계산합니다. Cover gradient는 검정과 검정에 가까운 무채색을 제외한 최다 색상으로 아래에서 올라옵니다. 모두 검정에 가까우면 회청색을 사용합니다. 음량과 저음, 중음, 파형에 따라 높이가 변합니다.

Microphone → Start listening에서 마이크 권한을 허용하면 Windows 기본 마이크로 분석합니다. 링크를 닫고 Match tracks on this device를 켜면 등록한 곡과 내장 샘플을 대조합니다. Microphone을 다시 누르면 입력이 꺼집니다. Music Link 자체 재생에는 마이크나 화면 공유가 필요 없습니다. 분석용 소리는 짧은 메모리 버퍼에서 처리하며 저장하거나 업로드하지 않습니다. 재생과 커버 검색에는 인터넷이 필요하며 해당 서비스에 링크, 곡명 등의 요청이 전달됩니다. WebView2 사용자 데이터는 %LOCALAPPDATA%\Patina에 남습니다.

소스 및 재빌드
app 폴더에 화면 코드가, source 폴더에 Windows 호스트와 분석기 코드가 있습니다. source/Build.ps1은 동봉한 WebView2 라이브러리와 .NET Framework 4.x 컴파일러를 사용합니다. Microsoft.Web.WebView2 1.0.4370.26의 사용 조건은 LICENSE.txt와 NOTICE.txt에 있습니다. Windows 프로세스 오디오 분석은 Microsoft의 ApplicationLoopback 공개 샘플을 참고해 구현했습니다. Windows-classic-samples-LICENSE.txt를 함께 확인하세요.
https://github.com/microsoft/Windows-classic-samples/tree/main/Samples/ApplicationLoopback
