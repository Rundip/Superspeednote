# Super Speed Note 보안 검토 자료 (IT·보안 담당자용)

로컬 전용 메모 앱입니다. 백신이 '알 수 없는 프로그램'으로 판단하는 이유와 실제 동작을 정리했습니다. (1.8.32 기준, 2026-12-25 소스 코드와 대조)

## 1. 요약

| 항목 | 내용 |
|---|---|
| 종류 | Windows 데스크톱 메모 앱 (C# .NET Framework 4.8 + Microsoft Edge WebView2) |
| 네트워크 | **앱은 서버가 없고 데이터를 보내지 않음** (업데이트 확인·통계·광고 없음). 앱이 인터넷 주소를 여는 경우는 두 가지뿐: 메모 속 링크를 Ctrl+클릭하면 기본 브라우저로 엶 · 웹 페이지에서 그림이 섞인 글을 붙여넣으면 그 그림을 원래 주소에서 불러와 표시. 화면을 그리는 Microsoft WebView2 엔진의 자체 통신은 3장 참고 |
| 관리자 권한 | 필요 없음 (현재 사용자 범위에서만 동작) |
| 데이터 위치 (exe) | `%APPDATA%\SuperSpeedNote` (메모·설정·백업·휴지통), `%LOCALAPPDATA%\SuperSpeedNote` (화면 엔진 캐시, 창 위치, 오류 기록), `문서\Super Speed Note 백업` (앱을 지워도 남는 백업 · 설정에서 끄거나 폴더 변경), `%LOCALAPPDATA%\Programs\SuperSpeedNote` (Windows 시작용 exe 사본) |
| 데이터 위치 (Store) | 앱 전용 폴더 `%LOCALAPPDATA%\Packages\Mukhodeveloper.Superspeednote_…` + 위의 `문서\Super Speed Note 백업` |
| 소스 코드 | 전체 공개: https://github.com/Rundip/Superspeednote |
| 배포 형태 | Microsoft Store (Microsoft가 심사하고 서명, 제품 ID 9N4JKW5GFTHS) · 단일 exe (서명 없음) |

## 2. 백신 휴리스틱에 걸릴 수 있는 동작과 그 이유

| 동작 (Windows API) | 왜 필요한가 | 범위 |
|---|---|---|
| 전역 단축키 등록 (`RegisterHotKey`) | 어떤 프로그램에서든 메모·검색창을 단축키로 부르기 | 사용자가 지정한 조합만. 키 입력을 가로채거나 기록하지 않음 (키보드 훅 없음) |
| 맨 앞 창 추적 (`SetWinEventHook` EVENT_SYSTEM_FOREGROUND) | 단축키를 다시 누르면 직전에 쓰던 창으로 돌아가기 | 창 핸들만 기억, 내용은 읽지 않음 |
| 키 입력 보내기 (`keybd_event` Ctrl+V 한 번) | '원래 창에 붙여넣기' 기능 | 사용자가 Enter 등으로 붙여넣기를 실행한 순간에만 |
| 키 상태 확인 (`GetAsyncKeyState`) | 붙여넣기 직전, 사용자가 누르고 있던 Ctrl·Shift·Alt·Win·Enter를 뗐는지만 확인 | 그 6개 키(왼쪽·오른쪽 Win 포함), 최대 1.8초 동안만. 기록하지 않음 |
| 대상 프로그램의 권한 확인 (`OpenProcess` 제한된 정보 조회, `GetTokenInformation`) | 붙여넣을 프로그램이 관리자 권한으로 실행 중이면 Windows가 키 입력을 막으므로 미리 알려 주기 | 관리자 권한인지 여부만. 메모리·내용은 읽지 않음 |
| 창 앞으로 가져오기 (`SetForegroundWindow`, `AttachThreadInput`) | 단축키로 부른 메모 창이나 돌아갈 창이 다른 창 뒤에 숨지 않게 하기 | 창을 앞으로 가져오는 순간에만 |
| 클립보드 읽기·쓰기 | 붙여넣기·복사 기능 | 사용자가 붙여넣기·복사를 실행한 순간에만. 지켜보거나 기록하지 않음 |
| 시작 프로그램 등록 (`HKCU\...\Run`) | 로그인 시 '단축키 대기' 상태로 실행 | 설정에서 단축키 대기/트레이 상주/창 열기/끔 선택. Store 버전은 Windows 시작 작업 사용 |
| 임시 파일 (`%TEMP%\SuperSpeedNote-drag`) | 메모를 바탕화면·다른 프로그램으로 끌어 꺼낼 때 파일로 만들기 | 사용자가 끌어 낼 때만. 다음에 끌어 낼 때 30분 지난 것은 지움 |
| 내장 라이브러리 로드 | WebView2 SDK(Microsoft 공식 DLL)를 exe 하나에 넣기 위해 리소스로 포함 | Microsoft.Web.WebView2 1.0.4258.31 |

## 3. 직접 확인하는 방법

- **빌드 재현:** 소스를 받아 `powershell -ExecutionPolicy Bypass -File build.ps1` 실행. Windows에 기본 포함된 C# 컴파일러와 nuget.org의 Microsoft WebView2 SDK만 사용합니다.
- **통신 확인:** 실행 중 방화벽 로그나 Process Monitor로 외부 연결을 확인할 수 있습니다. 앱(`SuperSpeedNote.exe`)이 요청하는 인터넷 주소는 메모에 든 웹 그림의 주소뿐입니다.
- **화면 엔진의 자체 통신:** 화면은 Microsoft Edge WebView2(`msedgewebview2.exe`, Windows 구성 요소)가 그립니다. 이 엔진은 앱과 별개로 Microsoft 서버와 통신합니다. 앱은 엔진의 백그라운드 통신·구성 요소 업데이트·SmartScreen 검사를 끄고 시작하지만, 엔진이 보내는 필수 진단 정보와 비정상 종료 때의 오류 보고까지 끄지는 않습니다. 선택 진단 정보는 Windows의 진단 데이터 설정을 따릅니다([Microsoft 문서: Data and privacy in WebView2](https://learn.microsoft.com/microsoft-edge/webview2/concepts/data-privacy)).
  - 2026-12-25에 1.8.32를 예시 메모로 두 번(40초, 30초) 지켜본 결과: 앱(`SuperSpeedNote.exe`)은 외부에 연결하지 않았고, 엔진은 두 번 모두 시작 7~8초 뒤 Microsoft 서버에 한 번 연결했습니다. 엔진의 통신 기록까지 본 두 번째 관찰에서 메모 화면이 요청한 외부 주소는 없었고, 엔진이 연결한 주소의 이름은 `substrate.office.com`(Microsoft 365)이었습니다. (엔진 버전 159.0.4402.78)
- **제거:** Store 버전은 Windows 설정 › 앱에서 제거. exe 버전은 실행 파일 삭제 + 위 데이터 폴더 삭제 + (있으면) `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\SuperSpeedNote` 값 삭제.

## 4. 파일 지문

릴리스마다 SHA-256 값이 달라집니다. 받은 파일의 값은 PowerShell에서 `Get-FileHash .\SuperSpeedNote.exe` 로 확인하세요.

| 버전 | SHA-256 |
|---|---|
| 1.8.32 (exe) | `221F776238BFF5D3206678CD16BACF6E395FC4969D67631BEFD4E3F1B3655B28` |
| 1.3.0 (exe) | `7C22F0EA46F6709E4BB171359401CC2E61CCA5685EF6A00DA7CE1323432525A8` |
