# Wordville Village 1.2

Android에서 실행되는 영어 학습 앱입니다. WebView 내부에서 HTML·JavaScript·Canvas로 픽셀 마을을 그립니다. Unity 프로젝트는 아닙니다.

## 마을과 학습

- 첨부 레퍼런스의 석조 건물·가로수·광장·카페·중앙 탑 구성을 참고한 자체 Canvas 픽셀 그래픽
- 주민 12명: 알렉스, 엘리엇, 하비, 샘, 세바스찬, 셰인, 헤일리, 레아, 마루, 페니, 애비게일, 에밀리
- 연결된 산책로 위 이동, 가까이 만난 주민끼리 대화, 대화 기록, 주민 선택 후 연관 단어 학습
- 기기의 현재 시간으로 낮(06–18시)·저녁(18–20시)·밤(20–06시) 전환. 일출·일몰 관측값은 사용하지 않습니다.
- 낮·밤 미리보기, 확대·축소, 주민 움직임 일시 정지
- 앱을 연 동안만 시뮬레이션이 실행됩니다. 오프라인에서도 마을은 동작합니다.
- 단어·표현 카드 5,622개, Day·검색 필터·복습·개념 조합. 기존 20개 단어의 예문을 유지합니다. Word Card 뜻 보기/숨기기는 반복 토글입니다.
- 주민 대화는 준비된 문장입니다. AI 생성 대화나 여러 실제 사용자 간 멀티플레이는 아닙니다.

## 이미지 서버

Wordville 전용 Supabase 프로젝트(서울), 비공개 `wordville-images` 버킷을 사용합니다.

- 앱 하단에서 이메일로 회원가입 → 이메일 인증 → 로그인
- 로그인 후 단어 카드에서 선택한 이미지는 본인 계정의 서버 폴더에 저장
- 같은 계정으로 다른 기기에서 로그인하면 단어별 이미지 조회 가능
- PNG/JPEG/WebP/GIF, 개별 이미지 5 MiB 이하. SVG·그 외 파일은 차단
- RLS(행별 접근 규칙)로 본인 폴더만 조회·업로드·교체·삭제 가능
- 로그인 전 이미지는 IndexedDB(기기 안의 저장 공간)에 저장
- 서버 연결 실패 시 기기 저장 여부를 표시하고 재시도 버튼 제공
- 현재 앱의 로그인 전 기존 이미지는 사용자가 `이 기기의 기존 이미지 서버에 복사`를 눌러 이전
- 학습 점수·복습 기록·개념 도감은 기기 저장이며 서버 동기화 대상은 이미지입니다.

공개 클라이언트에는 publishable key만 포함합니다. service-role key는 포함하지 않습니다.
서버 설정 SQL: `server/storage.sql`. Wordville 전용 프로젝트에 적용되어 있습니다.

## 모든 기기에서 같은 기록 (2026-12-25)

어떤 기기에서 열든, 로그인했든 안 했든 **같은 사진과 학습 기록**을 보여 줍니다. 한 사람이 쓰는 앱이라 코드나 비밀번호를 입력하지 않습니다.

- 대상: 기억 이미지, XP·코인·복습 기록, 생각코딩 노트와 상태 기록, 문장, 마을·방·게임 기록, 게시판 공지, 화면 언어와 마지막 Day 선택
- 저장: 기록이 바뀌면 몇 초 뒤, 그리고 앱에서 나갈 때 자동으로 저장합니다. 연결이 없으면 기기에 두었다가 연결되면 저장합니다.
- 불러오기: 앱을 열거나 앱으로 돌아올 때. 사용 중에는 화면을 바꾸지 않고, `더보기`의 `지금 저장하고 불러오기`로 바로 불러올 수 있습니다.
- **앱 주소를 아는 사람은 누구나 이 기록과 사진을 보고, 추가하고, 바꿀 수 있습니다.** 개인정보나 개인적인 사진은 올리지 마세요. 로그인한 기기의 사진도 여기에 올라갑니다.
- 앱에서는 아무것도 완전히 지워지지 않습니다. 삭제한 사진은 숨김 처리되고, 기록은 이전 버전이 서버에 남습니다. 되돌리는 방법은 `server/shared-images.sql` 4번에 있습니다.

### 합치는 규칙 (`record-merge-model.js`)

- 한쪽에서만 바뀐 것은 그대로 받아들입니다. 노트·문장·복습 기록·사진은 양쪽 것을 모두 남기고, 같은 항목을 양쪽에서 고쳤으면 나중 것을 씁니다.
- XP·코인은 마지막으로 맞춘 뒤 각 기기에서 늘어난 만큼 더합니다. 처음 합칠 때는 두 번 세지 않도록 더 큰 값을 씁니다.
- 지운 문장과 사진은 다른 기기에서도 지워집니다. 기기 데이터가 통째로 사라진 경우는 삭제로 보지 않습니다.
- 로그인하면 그 계정의 백업과 이 기기의 기록을 같은 규칙으로 합칩니다.
- 계정 백업도 같은 규칙을 씁니다. 다른 기기가 먼저 백업했으면 실패하지 않고 합쳐서 저장하며, 형식이 잘못된 사진은 그 사진만 제외합니다.

### 서버 설정 (프로젝트 소유자가 한 번)

Supabase 대시보드 → SQL Editor에서 `server/shared-images.sql` 전체를 실행합니다. 여러 번 실행해도 안전합니다. 실행 전에는 앱이 기존 방식(기기 저장)으로 동작하고, 실행 후 앱을 다시 열면 자동으로 켜집니다.

### 확인

- `npm test` — 합치기 규칙, 공용 사진 규칙, 서버 권한 정책
- `node tests/record-sync-browser.cjs` — 비로그인 기기 여러 대, 로그인 시 합치기, 동시 저장, 오프라인, 삭제
- `node tests/backup-devices-browser.cjs` — 두 기기를 번갈아 쓰는 계정 백업, 잘못된 사진, 첫 로그인
- `node tests/shared-gallery-browser.cjs` — 사진 추가·삭제·보관함·오프라인

## HTML5 Canvas 영단어 미니게임 4종 (2026-11-22)

- 더보기 → 혼자 하는 단어 게임: Canvas 낚시(하치와레), 잡초 뽑기(치이카와), 음식 줍기 3단계, 나의 방 꾸미기.
- 공통 Canvas 좌표 600×1000 고정; DPR 2 이상에서 1200×2000 백버퍼. 상단 18,16 나무 프레임 낮/밤 위젯, 상단 중앙 단어/뜻, 우측 4칸 도감, 좌하단 24,660 NEW 카드.
- 낚시: 30,855의 540×115 게이지로 판정. 잡초: 적합/중간/비적합. 음식: 3지선다 후 발견·줍기·획득의 3단계 애니메이션.
- 나의 방: 쿼터뷰 자유 가구 배치/드래그. 별도 wordville_room_v1 저장 및 기존 학습 백업에 포함. 배치 초기화는 가구 보유 내역을 보존.
- 외부 더미 단어 없이 기존 WordvilleWords·Wordville.review·save를 사용. Android→JS 공개: window.wordvilleGame.loadWordsFromAndroid(wordList). JS→Android: window.AndroidBridge.onWordLearned(wordId, gameType). 네이티브 콜백으로 XP를 이중 지급하지 않음.
- Android 앱 복귀 시 Canvas 루프를 재개하고 백그라운드에서는 멈춤. 기존 학습 기록, 코인, 단어장 보존.
- scripts/build-canvas-minigame-art.py는 **낚시를 제외한 11개 PNG**(치이카와 상태 및 음식 줍기 이미지 6개, 해당 배경 3개, 아틀라스 2개)만 생성합니다. 기존 사용자가 제공한 PNG는 덮어쓰지 않습니다. **낚시에서는 도형 Fallback이 없습니다.**
- 낚시 이미지 3개는 프로젝트의 **app/src/main/assets/images/fishing/** 폴더에 `bg_fishing.png`, `hachiware_idle.png`, `hachiware_catch.png` 이름으로 넣어야 합니다. 3개가 모두 준비되면 빌드하여 APK에 포함합니다. 기존 `bg_dock.png`는 사용하지 않습니다.
- 낚시 배경은 600×1000 Canvas 전체에 먼저 렌더링하고, 캐릭터 idle/catch PNG를 부두 위치에 덧그립니다. 하치와레 PNG의 흰 배경은 **이미지 외곽에 연결된 흰 픽셀만 투명화**하므로 얼굴·몸의 흰색은 보호됩니다. `onerror`가 실패 경로를 Console에 기록합니다. PNG가 없으면 배경과 캐릭터를 비워 두고 파일 오류를 표시합니다.
- 터치 스크롤: Canvas 영역도 세로로 스와이프할 수 있습니다. 낚시/잡초 판정은 탭을 완료한 경우에만 발생하며, 방 가구만 작은 전용 드래그 영역에서 터치를 잡습니다.
- 아트는 교체 가능한 기본 파스텔 일러스트입니다. 사용자 제공 고품질 동일 경로 PNG로 교체 가능하며 공식 원작 이미지 복제본은 아닙니다.
- 실제 Android WebView는 보안상 file:// 대신 https://appassets.androidplatform.net/assets/의 WebViewAssetLoader를 사용하여 기존 앱 저장 데이터의 출처를 유지합니다.
## 2026-11-22 · 영상 참고 혼자 하는 영어 게임

첨부된 두 개의 게임 시연 영상에서 확인한 기능 중 **친구 대결·온라인 순위 기능은 제외**했습니다.

- Word Card에서 학습 중인 5,000개 이상의 VOCA 단어를 그대로 사용합니다. **더보기 → 혼자 하는 단어 게임** 또는 **나의 단어장 → 🎮 1인용 단어 게임**에서 실행합니다.
- **🎣 낚시**: 한국어 뜻을 보고 4개 영어 보기 중 맞는 답을 고릅니다.
- **🪓 벌목**: 영어 단어와 일치하는 한국어 뜻을 고릅니다.
- **🐑 포획**: VOCA 카드 자체에 예문이 있는 단어는 해당 `example`을 사용합니다. 그 외 단어는 Wordville의 기존 오프라인 영어 대화 예시 중 해당 단어가 포함된 문장을 찾아 빈칸으로 출제합니다. 사용한 예문 출처는 풀이 후 표시합니다. 대화 예시는 학습용으로 생성된 문장이며 원본 PDF에서 그대로 발췌한 예문이 아닙니다.
- **간격 복습**: 기존 Wordville 엔진의 정답 1·3·7·14·30일, 오답 10분 후 다시 보기 규칙을 사용합니다. Day / 복습 예정 / 틀린 단어 범위를 직접 선택할 수 있습니다.
- **보상**: 기존 Wordville XP·코인을 사용합니다. 복습 기한에 맞는 정답에 한해 코인 보상을 추가하고, 하루 10문제 완료 시 한 번 보너스를 지급합니다.
- **내 방**: 코인으로 가구 8종과 벽지 3종을 구매·배치·숨기거나 위치를 변경합니다. 맞힌 단어가 액자로 전시되며 다른 단어로 바꿀 수 있습니다.
- **저장**: 게임별 정답률·오답·가구·액자·벽지를 `wordville.solo-learning.v1`에 기기 내 보관합니다. 기존 `wordville.rebuilt.v1` 학습 기록과 합치지 않고, 기존 복습/코인 API로만 연동합니다. 계정 백업 시 신규 기록도 포함됩니다.
- 외부 서버, 새 유료 API, 친구와의 연결은 필요하지 않습니다.
- 새로운 게임 화면은 시연 영상의 학습 **기능을 참고하여 별도 제작한 UI**이며 영상 속 아트·캐릭터를 그대로 복제한 것은 아닙니다.

## Pixabay 이미지 검색 키 저장 (2026-11-21)

- 단어 카드 → 이미지 검색 → Pixabay → 무료 API 키 입력 → **연결 테스트 및 저장**을 누릅니다.
- 연결에 성공하고 저장 체크가 켜져 있으면 Android Keystore(AES-256-GCM)로 암호화한 뒤 앱 전용 SharedPreferences에 보관합니다.
- 같은 Android 앱을 다시 실행하면 저장된 키를 자동으로 불러오므로 검색마다 다시 입력할 필요가 없습니다.
- **저장된 키 삭제** 버튼으로 키와 입력값을 지울 수 있습니다. 저장 체크를 끄면 저장된 키는 지우고, 현재 화면에서만 사용할 수 있습니다.
- 잘못된 키나 네트워크 오류는 새 키로 저장하지 않습니다. Pixabay 실패 시 Wikimedia Commons 결과로 전환합니다.
- 키는 GitHub·Supabase·웹 LocalStorage에 저장하지 않으며, 앱 데이터 삭제·재설치 시 키가 사라질 수 있습니다.
- 일반 모바일 브라우저에서는 Android Keystore를 사용할 수 없어 키를 자동 저장하지 않습니다. 앱의 경우에만 암호화 자동 저장이 작동합니다.
- 실제 Pixabay API 연결 성공 여부는 사용자가 발급받은 유효한 개인 키와 네트워크가 필요합니다.

## 기존 앱과 설치

이전 1.0 설치본의 서명 키를 이어받을 수 없어서 새 테스트 앱 ID는 `com.wordville.app.village`, 이름은 **Wordville Village**입니다. 기존 Wordville을 삭제할 필요가 없습니다. 기존 앱의 기기 저장 기록은 새 앱으로 자동 이전되지 않습니다.

테스트용 debug 서명입니다. 향후 테스트 APK는 CI의 debug keystore 캐시를 재사용하지만 캐시 삭제·만료 시 서명이 달라질 수 있습니다. 정식 배포 시 소유자가 보관하는 별도 서명 키와 보안 CI 비밀 저장 설정이 필요합니다. 서명 키를 공개 저장소에 넣지 마세요.

## 개발·확인

Node.js 22 이상, Python 3:

```sh
npm ci
npm run build:web
npm test
npm run serve
```

`http://localhost:4173`에서 미리볼 수 있습니다. Supabase SDK는 로컬 파일로 묶이므로 CDN 스크립트가 필요 없습니다.

로컬에서 바로 실행해도 주민·반려동물 이미지가 404로 빠지지 않도록
`app/src/main/assets/sprites32/`, `walk48/`, `idle48/`의 생성된 시트를 저장소에 포함합니다.
스프라이트 생성 코드를 수정했을 때만 다음 순서로 다시 생성합니다(Python Pillow 필요).

```sh
python scripts/build-audited-sprites.py
python scripts/build-walk48.py
python scripts/build-idle48.py
```

모바일 브라우저 테스트:

```sh
npx playwright install chromium --only-shell
node tests/browser.cjs
```

브라우저 테스트 전 `npm run serve`로 서버를 켜야 합니다. GitHub Actions는 Chrome을 지정해 같은 테스트를 실행합니다.

Android: JDK 17, Gradle 8.9, SDK 35. 영국식 발음용 파일 생성에는 eSpeak NG와 LAME을 사용합니다. 기기의 영국식 음성을 재생할 수 없을 때 앱에 포함된 합성 음성을 재생합니다.

```sh
python scripts/build-uk-pronunciation.py
gradle assembleDebug assembleDebugAndroidTest lintDebug
```

GitHub Actions의 Android 기기 테스트는 API 35 가상 기기에서 설치·시작·WebView 로딩·뜻 토글·주민 12명·야간 전환을 검사합니다. 본인의 실제 갤럭시에서 설치·사진 선택·이메일 로그인도 확인해야 합니다.

APK는 Actions 실행의 `wordville-android-apk`에서 받을 수 있습니다.

## Unity·Blender로 확장할 때

현재 저장소는 Android Studio에서 폴더를 열 수 있는 Gradle 프로젝트입니다. Unity는 사용하지 않습니다. 3D로 전환하려면 Blender에서 모델을 만들어 FBX로 내보내고 Unity에서 장면·이동·상호작용을 구현해야 합니다. Unity에서 Android APK를 바로 빌드하거나 Gradle 프로젝트를 내보내 Android Studio에서 빌드할 수 있습니다. 현재 웹 화면이 Unity 장면으로 자동 변환되지는 않습니다.

## 1.2 단어장 확장

- 업로드한 PDF에서 6,251항목을 추출하고 중복을 합쳐 5,620개 단어·표현 카드로 구성했습니다. 이디엄 120개를 포함합니다.
- Day 01–30 / 이디엄 분류, 영문·뜻 검색, 한 화면 60개와 이전·다음 이동을 지원합니다.
- 복습은 선택한 Day와 검색 결과 중 복습할 시간이 된 단어에서 20개·40개·전체를 선택합니다. 단어 카드에 원본 PDF 쪽수를 표시합니다.
- 기존 20개 단어 ID, localStorage 키와 IndexedDB 이름을 유지합니다. 기존 배포 APK의 서명 키를 복구할 수 없어 applicationId를 `com.wordville.app.village.vocabulary.reviewed`로 분리했습니다. ‘Wordville 검수 단어장’으로 기존 앱과 함께 설치되며, 이전 앱과 데이터는 유지됩니다. 기존 앱에서 학습 기록 서버 저장·이미지 서버 복사 후, 새 앱에서 같은 계정으로 로그인하고 서버 학습 기록 불러오기를 선택합니다. 이 과정은 사용자가 직접 선택하며 자동 전송하지 않습니다.
- PDF 원본과 스캔 이미지는 APK에 포함하지 않습니다. 새 단어의 예문은 생성하지 않았으며, 기존 예문은 유지합니다.
- OCR 결과에는 잔여 오독이나 누락이 있을 수 있습니다. 책 전체 7,600여 표현을 모두 수록했다는 뜻은 아닙니다. 5,622개 기존 카드 텍스트를 직접 검토하고, 수정 후보 원본 435개 크롭 및 영문 불일치 후보 27개 크롭을 확인했습니다. 전체 원본 이미지의 수동 대조 완료나 절대 무오류를 뜻하지 않습니다. 추출 통계는 `docs/vocabulary-import.json`에 있습니다.

## 1.2.1 단어 검수

- 명시적 뜻 수정 433항목, 철자·표기 수정 73항목. 쉼표·마침표·중복 뜻도 정리했습니다. 변경 내역은 `docs/vocabulary-audit-changes.json`, 검수 범위는 `docs/vocabulary-audit.json`에 있습니다.
- effect / inform / representative 중복 카드의 옛 ID를 별칭으로 보존합니다. 기존 복습 기록과 개념 기록을 삭제하지 않으며, 옛 ID로 저장한 이미지도 찾습니다. 학습 기록 변환 전 기기 백업을 남깁니다.
- fair에 섞인 PDF 164쪽의 fall을 분리했습니다. fair의 실제 Day 9 / PDF 166쪽 연결은 유지합니다.
- 재현: `git show 080d91c:app/src/main/assets/words.json > /tmp/wordville-before-audit.json` 후 `python3 scripts/vocabulary-audit/apply.py /tmp/wordville-before-audit.json`.

## Wordville 2 APK 서명과 설치 (2026-12)

이전 서명 키가 GitHub 캐시에서 사라져 `…vocabulary.safeinstall` 앱(2.10.3.659 이하)을 더는 업데이트할 수 없습니다. 새 APK는 새 키와 `com.wordville.app.village.vocabulary.stable` / “Wordville 2”로 별도 설치되며, 이전 앱과 그 기록은 그대로 남습니다.

- 서명 키는 저장소 비밀 값 `WORDVILLE_KEYSTORE_BASE64`(키 파일을 Base64로 바꾼 한 줄)에서만 읽습니다. 값이 없거나 인증서 지문이 다르면 빌드를 멈추며, 새 키를 자동으로 만들지 않습니다.
- 키 원본은 소유자가 따로 보관합니다. 저장소, 이슈, 빌드 결과물에 올리지 않습니다. 원본과 비밀 값을 모두 잃으면 앱을 다시 업데이트할 수 없습니다.
- 기록 옮기기: 이전 앱에서 로그인해 백업한 뒤 Wordville 2에서 같은 계정으로 로그인합니다. 확인하기 전에는 이전 앱을 삭제하지 마세요.

## 검수 APK 서명과 설치 (1.2.1 당시 기록)

1.2.0 빌드의 서명 캐시 경로에 키 파일이 존재하지 않아 서명 키를 복구할 수 없었습니다. 1.2.1 검수 APK는 `com.wordville.app.village.vocabulary.reviewed` / “Wordville 검수 단어장”으로 별도 설치되며 이전 앱과 그 기록을 유지합니다. 새 빌드는 명시적인 키 경로를 사용하며, 키 캐시와 공개키로 암호화한 복구용 백업을 생성합니다. 개인키와 복호화된 서명 키는 저장소에 포함하지 않습니다. 로컬 빌드에는 `WORDVILLE_KEYSTORE`에 해당 키 파일 경로를 지정합니다.

## v1.9.0 원본 참고 이미지 직접 적용
- 기존 도형 배경 대신 사용자가 제공한 참고 이미지의 리사이즈 WebP를 앱 로컬 assets에 포함했습니다. 다운로드 없이 오프라인에서 표시됩니다.
- 전체 지도에 원본 마을 한 장을 사용하고, 17개 장소 화면은 제공된 8개 장소 이미지와 마을 장면에서 개별 크롭했습니다. 각 장소 이미지 해상도 640×525, 맵 이미지 840×1120입니다.
- 같은 원본 이미지가 여러 장소에 사용됩니다. 체육관·의료시설·아이스크림 등 정확한 기능별 외관이 원본에 없으므로 개별 장면의 1:1 시각적 일치를 보장하지 않습니다.
- 맵은 화면 크기에 맞춰 원본 이미지 비율을 유지하여 표시합니다. 주민 12명의 별도 걷기 애니메이션, 대화, 학습 데이터는 유지됩니다.


## Wordville v2.0.0 — 12 residents at original resolution and fountain-safe stairs
- Portrait source is the provided 1536×1152 PNG, copied without any resizing or recompression; every resident has a 384×384 source region, instead of the old 80×80 source.
- Walking/standing sprites come from the user's 1536×1152 scene sheet. Original figures were cropped at native resolution, the cream card background masked, and the resulting 1312×756 RGBA atlas compressed **losslessly** as WebP. Pixel content of surviving characters is unchanged.
- Animation reuses these two supplied poses, adds a small timed stride, gentle sway, and stair-specific bob/lean. Additional truly drawn leg-direction frames were not present in the reference source; this procedural movement is not a claim of pixel-for-pixel new pose reproduction.
- The new connected 19-node sidewalk graph avoids an ellipse around the central fountain including safety margin, and the entrance steps have explicit stair edges and step motion. A deterministic simulation test checks 6000 ticks for fountain collisions.
- The exact original visual detail is preserved as file data; a mobile screen renders portraits smaller than their original 384×384 source dimensions. Portraits are downsampled smoothly for display rather than magnified from 80×80 pixels.
- Existing install package ID, signing identity, Wordville words, and local study history remain unchanged.

## v2.0.1 걷기 이미지 품질 재검수
- 기존 v2.0.0 1312×756 WebP 아틀라스에서 일부 옷/팔이 투명하게 뚫려 보이는 부분을 확인했습니다.
- 손실 없는 PNG 2560×768 아틀라스를 새로 적용했습니다. 주민 12명 각각 160×256 크기의 프레임 4개(원본 서기, 원본 걷기, 서기 변형, 걷기 변형)로 구성합니다. 원본 서기·걷기 픽셀은 마스킹된 앞쪽 부분을 제외하면 원본 색상을 유지합니다.
- 원본 초상화 PNG SHA-256: 0e70bab534788338dbc7e454a88205adb6019a3c39a7f212eba11ee073254219 (사용자가 보내주신 파일과 일치).
- 원본과 픽셀 단위로 같은 것은 초상화 원본 파일입니다. 작은 스마트폰 화면은 화소 수와 크기 때문에 원본 수준을 항상 그대로 표시할 수는 없으며, 새 포즈 2개는 기존 이미지에서 파생한 동작입니다.

## v2.1.0 실내 이동·주민 애니메이션 복구 (2026-11-11)

- 앱에 이미 포함된 `portraits/wordville-walk-4phase.png`(2560×768)을 실내 및 마을 캐릭터 렌더링에 직접 연결했습니다. 이전의 실제로 없는 `walk/<이름>.png` 요청은 제거했습니다.
- 원본 스프라이트는 주민별 4개 자세입니다. 8개의 재생 단계는 기존 4자세를 앞뒤로 배치한 것입니다. 위/아래 방향의 고유 원본 이미지가 별도 제공된 것은 아닙니다.
- 장소 17개별 타일 기반 실내 이동, 가구·벽 회피, NPC 간 이격, 터치·방향키 이동 및 '충돌 영역' 검사용 표시를 보강했습니다. 가구를 누르면 가장 가까운 접근 가능한 타일로 이동합니다.
- 수영장·햄버거 가게·서점에는 포함된 오프라인 WebP 배경을 유지합니다. **원본 참고 이미지 속 모든 가구 위치와 작성된 충돌 타일의 정확한 일치까지 검증하거나 보장하지 않습니다.** '충돌 영역' 버튼으로 현재 충돌 위치를 직접 확인할 수 있습니다.
- `npm test`에 17개 장소의 충돌·경로, 실사용 아틀라스 존재 여부 검사를 추가하고 Android 에뮬레이터 검사에도 주민 애니메이션 및 실내 이동 경로를 추가했습니다.
- 기존 설치 패키지 ID 및 서명 키 설정은 변경하지 않고 Android 버전 코드만 10으로 올렸습니다. 실제 갤럭시 기기의 모든 환경에서 설치·동작이 확인된 것은 아닙니다.

## v2.2.1 실내 출입구·배경 좌표 보완 (2026-11-12)
- 장소 화면에 **마을로 나가기** 버튼을 추가했습니다. 선택한 주민이 실제 출입구 타일로 걸어가 도착한 뒤 마을 탭으로 돌아갑니다. 도착 전 화면 전환이 발생하지 않도록 브라우저 회귀 테스트를 추가했습니다.
- 참고 배경 이미지 로딩 실패 시 나오는 대체 그림의 분수대 좌표·크기를 주민 경로에서 사용하는 충돌 영역과 일치시켰습니다. 자동 테스트로 두 값이 일치하는지 확인합니다.
- 버전 코드 12, 버전명 2.2.1. 설치 식별자와 서명 설정은 기존 값을 유지하며 학습 기록은 초기화하지 않습니다.
- 독립된 걷기 원본 포즈는 각 방향당 3개이며 4비트 재생 순서로 표시합니다. 원본 6~8개 독립 포즈나 제공된 모든 실내 이미지의 가구 좌표 완전 일치는 아직 보증하지 않습니다.

## v2.3.0 — 8개 서로 다른 걷기 자세 (2026-11-12)
- 주민 **12명 × 4방향 × 8개 실제 구별되는 이미지 프레임 = 384개**를 앱 내부 픽셀 캔버스에 생성합니다. 기존의 0-1-0-2 원본 반복 재생을 폐기했습니다.
- 새로운 8개의 픽셀 자세는 각 방향의 제공 원본 3자세를 바탕으로 상체·머리·얼굴의 원본 픽셀을 유지하고, 좌우 다리를 개별 이동시켜 생성합니다. **8장의 독립적으로 손그린 원본 이미지가 있다는 뜻은 아닙니다.**
- 재생 규격: 프레임당 32×48, 픽셀 정수 이동, 동일 지면 기준점, 보간 없이 렌더링. 주민 이동 거리와 동기화해 야외/17개 실내 모두 공통 렌더러를 사용합니다.
- 모바일 브라우저 테스트에서 12명×4방향 전부 8장의 프레임 픽셀 지문이 서로 다른지 검사합니다. Android 에뮬레이터에서도 8프레임 생성과 표시를 확인합니다.
- 학습 기록, 원본 주민 초상화, 앱 설치 식별자 및 서명 설정을 변경하지 않습니다. 버전 2.3.0 (코드 13).

## 화면 언어 (오프라인)

상단 `🌐` 버튼을 누르면 언어 선택 팝업이 열립니다. `한국어`, `English`, `简体中文`, `日本語` 중 선택하면 화면 메뉴와 등록된 안내 문구가 즉시 변경되며, 선택한 언어는 기기에 저장되어 다음 실행에도 유지됩니다. 영어 학습 단어·원본 한국어 뜻·저장된 노트와 진도는 번역으로 변경하지 않습니다. 학습 내용 및 일부 긴/새로 생성된 메시지는 원문으로 표시될 수 있습니다. 기기 밖의 번역 API는 사용하지 않습니다.

## 2026-11-21: Android 앱 전환 후 복귀 안정화

- 다른 앱을 열었다가 돌아왔을 때 마을 애니메이션을 복귀마다 **한 번만** 재시작하도록 변경하여 반복적인 프레임 취소를 방지합니다.
- Android WebView의 화면 복귀 요청 뒤 실제 새 프레임이 그려졌는지 확인하고, 일정 시간 안에 복원되지 않을 경우 화면을 복구합니다.
- 복귀 브라우저 회귀 테스트를 추가했습니다. 기기별 동작 확인은 최신 APK를 설치한 후 실제 Android 기기에서 별도로 검증해야 합니다.
- 학습 데이터 저장소 및 앱 패키지 식별자는 변경하지 않습니다. `main` 브랜치에 커밋 시 GitHub Actions가 APK 빌드·검사·Releases 배포를 시도합니다.
