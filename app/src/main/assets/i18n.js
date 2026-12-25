/* Wordville offline UI localization. Learning words/meanings and saved records remain unchanged. */
(() => {
'use strict';
const KEY='wordville.ui-language.v1';
const LANGS=['ko','en','zh-CN','ja'];
const NAMES={ko:'한국어',en:'English','zh-CN':'简体中文',ja:'日本語'};
const SHORT={ko:'한국어',en:'English','zh-CN':'中文',ja:'日本語'};
const lines=[
["옥스퍼드 사전","Oxford Dictionary","牛津词典","オックスフォード辞典"],
["옥스퍼드에서 이 단어 조회","Look up this word in Oxford","在牛津词典查这个词","オックスフォードでこの単語を調べる"],
["단어 세부내용","Word details","单词详情","単語の詳細"],
["브라우저에서 필요한 문장을 길게 눌러 복사한 뒤, Wordville로 돌아와 붙여넣으세요.","Press and hold text in the browser to copy it. Return to Wordville and paste it here.","在浏览器中长按所需文字并复制，再回到 Wordville 粘贴。","ブラウザーで必要な文を長押ししてコピーし、Wordville に戻って貼り付けてください。"],
["사전 내용과 내 메모","Dictionary text and my notes","词典内容和我的笔记","辞典の内容と自分のメモ"],
["붙여넣기","Paste","粘贴","貼り付け"],
["세부내용 저장","Save word details","保存单词详情","単語の詳細を保存"],
["세부내용 저장소를 열 수 없습니다.","Couldn't open word details storage.","无法打开单词详情的存储空间。","単語の詳細の保存先を開けません。"],
["입력칸을 길게 눌러 붙여넣기를 선택하세요.","Press and hold the text box and choose Paste.","长按输入框并选择粘贴。","入力欄を長押しし、貼り付けを選んでください。"],
["먼저 사전에서 텍스트를 복사하세요.","Copy text from the dictionary first.","请先从词典复制文字。","先に辞典のテキストをコピーしてください。"],
["최대 6,000자까지 저장할 수 있습니다. 더 짧게 복사해 주세요.","You can save up to 6,000 characters. Copy a shorter selection.","最多可保存 6,000 个字符。请复制较短的内容。","最大6,000文字まで保存できます。短い範囲をコピーしてください。"],
["붙여넣었습니다. 세부내용 저장을 누르세요.","Pasted. Tap Save word details.","已粘贴。请点击保存单词详情。","貼り付けました。単語の詳細を保存してください。"],
["단어 세부내용을 저장했습니다.","Word details saved.","已保存单词详情。","単語の詳細を保存しました。"],
["저장 후 변경된 내용을 다시 저장할 수 있습니다.","You can save changes made since the last save.","可以再次保存上次保存后所做的修改。","保存後の変更を再度保存できます。"],
["세부내용을 저장하지 못했습니다. 다시 시도해 주세요.","Couldn't save word details. Try again.","无法保存单词详情，请重试。","単語の詳細を保存できませんでした。もう一度お試しください。"],
["해석 피드백","Translation feedback","译文反馈","訳文フィードバック"],
["해석 피드백 열기","Open translation feedback","打开译文反馈","訳文フィードバックを開く"],
["외국어 원문과 내가 쓴 한국어 해석을 입력하세요. 뜻이 달라지기 쉬운 부분을 문장별로 확인할 수 있어요.","Enter the source text and your Korean translation to review meaning sentence by sentence.","输入原文和你写的韩语译文，逐句检查容易译错的意思。","原文と自分の韓国語訳を入力すると、意味が変わりやすい箇所を文ごとに確認できます。"],
["원문 언어","Source language","原文语言","原文の言語"],
["외국어 원문","Source text","外语原文","外国語の原文"],
["내가 쓴 해석","My Korean translation","我写的韩语译文","自分の韓国語訳"],
["영어","English","英语","英語"],
["일본어","Japanese","日语","日本語"],
["중국어","Chinese","中文","中国語"],
["스페인어","Spanish","西班牙语","スペイン語"],
["프랑스어","French","法语","フランス語"],
["독일어","German","德语","ドイツ語"],
["Google 번역으로 비교하기","Compare with Google Translate","使用 Google 翻译比较","Google 翻訳で比較する"],
["참고 해석","Reference translation","参考译文","参考訳"],
["문장별 해석 조언","Sentence-by-sentence feedback","逐句翻译建议","文ごとの訳文アドバイス"],
["참고 해석과 비교할 표현","Phrases to compare with the reference","可与参考译文对照的表达","参考訳と比べる表現"],
["원문에서 확인할 표현","Phrases to check in the source","原文中需核对的表达","原文で確認する表現"],
["전체 글","Full text","全文","全文"],
["참고 해석은 자동으로 번역한 예시이며, 작성한 내용은 기기에 저장됩니다.","The reference is machine-translated. Your draft is saved on this device.","参考译文由机器生成。填写的内容保存在此设备。","参考訳は機械翻訳です。入力はこの端末に保存されます。"],
["해석 피드백을 확인하세요.","Review your translation feedback.","查看译文反馈。","訳文フィードバックを確認してください。"],
["표현 조언을 표시했습니다. 참고 해석은 안드로이드 앱에서 사용할 수 있어요.","Tips are shown below. Reference translations are available in the Android app.","下方显示表达建议。参考译文可在安卓应用中使用。","表現のヒントを表示しています。参考訳は Android アプリで利用できます。"],
["미국식 듣기","Listen US","听美式发音","米国式を聞く"],
["영국식 듣기","Listen UK","听英式发音","英国式を聞く"],
["음성을 준비하고 있습니다.","Preparing audio.","正在准备语音。","音声を準備しています。"],
["미국식 발음 재생 중","Playing US pronunciation","正在播放美式发音","米国式の発音を再生中"],
["영국식 발음 재생 중","Playing UK pronunciation","正在播放英式发音","英国式の発音を再生中"],
["선택한 지역의 음성을 재생할 수 없습니다.","The selected accent is unavailable.","无法播放所选地区的发音。","選んだ地域の発音を再生できません。"],
["Cambridge 사전에서 듣기","Listen in Cambridge Dictionary","在剑桥词典中听发音","Cambridge 辞典で聞く"],
["어디서 쓰일까요?","Where is it used?","这个词用在哪里？","どこで使われる？"],
["단어장 Day 주제","Vocabulary Day topics","词汇表 Day 主题","単語帳の Day テーマ"],
["용례를 찾는 중입니다.","Looking up usage.","正在查找用例。","用例を調べています。"],
["표본에서 확인된 분야","Usage found in these categories","样本中出现的领域","サンプルで確認できた分野"],
["이 표본에서 확인되는 용례가 없습니다.","No instances found in this sample.","此样本中未找到用例。","このサンプルでは用例が見つかりませんでした。"],
["용례 자료를 불러오지 못했습니다.","Couldn't load the usage data.","无法加载用例数据。","用例データを読み込めませんでした。"],
["분야별 발견 횟수","Matches by category","各领域中的出现次数","分野別の出現回数"],
["숫자는 영어 예문 자료에서 단어를 찾은 횟수입니다. 여러 뜻과 활용형이 합산될 수 있습니다. 자료의 분야별 크기를 반영해 순서를 정합니다. 출처는 UD English EWT·GUM입니다.","Counts show matches in sampled English texts and may include multiple meanings and inflected forms. Categories are ranked relative to sample size. Source: UD English EWT and GUM.","数字是该词在英语样本文本中的出现次数，可能合计多种词义和词形。领域按样本规模调整后排序。来源为 UD English EWT 和 GUM。","数字は英語のサンプルで単語が見つかった回数です。複数の意味や活用形が含まれる場合があります。分野の資料量を考慮して並べています。出典は UD English EWT・GUM です。"],
["SKELL에서 실제 예문 더 보기","Find more examples on SKELL","在 SKELL 查看更多真实例句","SKELL で実例をもっと見る"],
["교재·학술 글","Textbooks and academic writing","教材与学术文章","教科書・学術文書"],
["블로그 글","Blog posts","博客文章","ブログ記事"],
["명사","Noun","名词","名詞"],
["동사","Verb","动词","動詞"],
["형용사","Adjective","形容词","形容詞"],
["부사","Adverb","副词","副詞"],
["전치사","Preposition","介词","前置詞"],
["관용 표현","Idiom","习语","慣用表現"],
["구·표현","Phrase","短语","句・表現"],
["품사 정보 없음","Part of speech unavailable","暂无词性信息","品詞情報なし"],
["대화·인터뷰","Conversation and interviews","对话与采访","会話・インタビュー"],
["이메일·편지","Emails and letters","邮件与书信","メール・手紙"],
["소설","Fiction","小说","小説"],
["게시판·질문답변","Forums and Q&A","论坛与问答","掲示板・質問回答"],
["사용법·여행 안내","How-to and travel guides","操作指南与旅行指南","ハウツー・旅行案内"],
["법정 기록","Court records","法庭记录","法廷記録"],
["뉴스","News","新闻","ニュース"],
["전기·해설 글","Biographies and essays","传记与评论文章","伝記・解説文"],
["후기","Reviews","评论","レビュー"],
["알렉스","Alex","亚历克斯","アレックス"],
["엘리엇","Elliott","艾略特","エリオット"],
["하비","Harvey","哈维","ハーヴィー"],
["샘","Sam","山姆","サム"],
["세바스찬","Sebastian","塞巴斯蒂安","セバスチャン"],
["셰인","Shane","谢恩","シェーン"],
["헤일리","Haley","海莉","ヘイリー"],
["레아","Leah","莉亚","リア"],
["마루","Maru","玛鲁","マル"],
["페니","Penny","佩妮","ペニー"],
["애비게일","Abigail","阿比盖尔","アビゲイル"],
["에밀리","Emily","艾米莉","エミリー"],
["치이카와","Chiikawa","吉伊","ちいかわ"],
["하치와레","Hachiware","小八","ハチワレ"],
["우사기","Usagi","乌萨奇","うさぎ"],
["랏코","Rakko","海獭","ラッコ"],
["쿠리만쥬","Kurimanju","栗子馒头","くりまんじゅう"],
["히나모리 모모","Momo Hinamori","雏森桃","雛森桃"],
["히츠가야 토시로","Toshiro Hitsugaya","日番谷冬狮郎","日番谷冬獅郎"],
["아이젠","Sosuke Aizen","蓝染惣右介","藍染惣右介"],
["호무라","Homura Akemi","晓美焰","暁美ほむら"],
["마도카","Madoka Kaname","鹿目圆","鹿目まどか"],
["토시로와 약속한 산책","Evening walk with Toshiro","和冬狮郎约好去散步","冬獅郎と約束した散歩"],
["모모와 약속한 산책","Evening walk with Momo","和雏森桃约好去散步","雛森と約束した散歩"],
["서로에게 마음을 전하는 중이에요.","They are telling each other how they feel.","他们正在向对方表达心意。","お互いの気持ちを伝え合っています。"],
["호무라가 먼저 마음을 전하고 마도카도 화답해요.","Homura opens up first, and Madoka returns her feelings.","焰先表达心意，小圆也回应了她。","ほむらが先に想いを伝え、まどかも応えます。"],
["마도카에게 줄 엽서를 들고 먼저 기다리기","Waiting early with a postcard for Madoka","带着送给小圆的明信片提前等候","まどかへの絵はがきを持って先に待つ"],
["마도카에게 먼저 마음을 전하기","Making the first move and telling Madoka how she feels","主动向小圆表达心意","まどかに先に気持ちを伝える"],
["호무라를 만나 마음에 답하기","Meeting Homura and returning her feelings","与焰见面并回应她的心意","ほむらと会い、想いに応える"],
["＋ 노트","＋ Notes","＋ 笔记","＋ ノート"],
["📝 노트 보기","📝 View notes","📝 查看笔记","📝 ノートを見る"],
["학습 진도","Learning progress","学习进度","学習進捗"],
["0번의 대화","0 conversations","0 次对话","会話0回"],
["영어·한국어","English/Korean","英语/韩语","英語/韓国語"],
["예약","reservation","预约","予約"],
["피로","fatigue","疲劳","疲労"],
["reservation 또는 예약","reservation or booking","reservation 或 预约","reservation または 予約"],
["건강 진단","health checkup","健康检查","健康診断"],
["단어와 연결할 이미지를 직접 저장해 보세요.","Save an image to remember this word.","保存有助于记忆此词的图片。","単語の記憶に役立つ画像を保存しましょう。"],
["기존 예시","Existing example","现有示例","既存の例"],
["원본 한국어 뜻","original Korean meanings","原始韩语释义","元の韓国語の意味"],
["단어의 뜻은 기기 내 번역으로 표시합니다. 처음 사용할 때 언어팩 다운로드가 필요할 수 있습니다. 원본 학습 데이터와 기록은 유지됩니다.","Word meanings use on-device translation. A language pack may download on first use. Original learning data and records stay unchanged.","单词释义使用设备端翻译。首次使用可能需要下载语言包，原始词库和学习记录保持不变。","単語の意味は端末内で翻訳します。初回は言語パックが必要な場合があります。元の学習データと記録は維持されます。"],
["언어 선택","Choose language","选择语言","言語を選択"],
["앱 메뉴와 안내 문구의 표시 언어를 변경합니다. 영어 단어와 원본 한국어 뜻은 유지됩니다.","Change the language of menus and guidance. English words and original Korean meanings stay unchanged.","更改菜单和提示的显示语言。英语单词与原始韩语释义保持不变。","メニューと案内の表示言語を変更します。英単語と元の韓国語の意味は変わりません。"],
["배경 그림에서 확인되는 일부 장소는 터치해 이동할 수 있습니다. 전체 장소 17곳과 주민의 집은 장소 둘러보기 버튼에서 선택하세요. 확대·축소와 구역 전환을 지원합니다.","Tap highlighted places on the map or explore all 17 places and residents' homes. Use zoom and map regions.","可点击地图上的地点移动。使用探索地点选择全部17个地点和居民住宅，并可缩放与切换区域。","地図上の一部の場所をタップすると移動できます。17か所と住民の家は「場所を探す」から選択でき、拡大・縮小も可能です。"],
["주민 스케줄은 기기 현지 시각 00:00~24:00 기준으로 반복됩니다. 시간 미리보기에서 원하는 시각을 선택할 수 있습니다.","Resident routines repeat daily based on local device time (00:00–24:00). Select an hour to preview.","居民日程按设备当地时间00:00–24:00每日重复。可选择时间预览。","住民の予定は端末の現地時間00:00～24:00に従って毎日繰り返します。時間を選んでプレビューできます。"],
["기존 주민 전용 단어 대신 해커스 VOCA의 Day, 60개 단위 페이지, PDF 원본 쪽을 직접 선택할 수 있습니다.","Choose any Hackers VOCA Day, 60-word page or original PDF page instead of fixed resident vocabulary.","可以直接选择词库 Day、每页60词或原始PDF页码，不限于居民专属单词。","住民ごとの固定単語ではなく、VOCA の Day・60語ごとのページ・元の PDF ページを選べます。"],
["00:00부터 24:00까지 1시간 단위로 생활 장소와 행동을 지정합니다. 변경 내용은 이 기기에 저장됩니다.","Assign a location and activity to each hour. Changes are saved on this device.","按小时设置00:00–24:00的地点和活动，修改保存在本设备。","00:00～24:00の各時間の場所と行動を設定します。変更はこの端末に保存されます。"],
["수영 레인을 예약하고 친구와 연습해요.","Book a swimming lane and practice with friends.","预订泳道，与朋友一起练习。","レーンを予約して友達と練習します。"],
["수영 수업에 참여할 수 있나요?","Can I join the swimming class?","我可以参加游泳课吗？","水泳教室に参加できますか？"],
["장소별 추천 단어에 제한되지 않습니다. 단어장 전체에서 검색해 원하는 주민과 영어 대화를 연습할 수 있습니다.","Search the full vocabulary and practice English dialogue with any resident.","可以搜索整个词库，与任意居民练习英语对话。","単語帳全体から検索して、好きな住民と英会話を練習できます。"],
["단어별 개요·주제·범주·필기·의견·요약·점검 내용을 Day별로 조회합니다.","Review each word's overview, topic, category, notes, thoughts, summary and checklist by Day.","按 Day 查看各单词的概述、主题、类别、笔记、意见、总结和检查项。","単語ごとの概要・テーマ・分類・メモ・意見・要約・確認を Day 別に表示します。"],
["기기 내부에 저장됩니다. 앱을 삭제하기 전에 계정 화면에서 클라우드 전체 백업 완료 상태를 확인하세요.","Stored on this device. Confirm a complete cloud backup before uninstalling the app.","数据保存在本设备。卸载前请在账户页面确认完整云备份已完成。","この端末に保存されます。アプリを削除する前にアカウント画面でクラウドバックアップを確認してください。"],
["직접 체크한 단어만 상태별 집계합니다. 체크하지 않은 단어는 미기록으로 표시합니다.","Only manually checked words are counted. Others are marked unrecorded.","仅统计手动标记的单词。其他单词显示为未记录。","手動で確認した単語だけを集計します。未確認は未記録として表示します。"],
["선택한 Day에서 기록된 날짜별 상태 체크 횟수입니다. 상태별 개선 정도를 뜻하지 않습니다.","Daily status-check counts for the selected Day; not a measure of improvement.","所选 Day 按日期的状态记录次数，不代表学习改善程度。","選択した Day の日付別チェック回数です。習熟度の改善を示すものではありません。"],
["저장 날짜별로 모아보고 사진을 누르면 해당 단어 카드가 열립니다.","Browse saved images by date; tap one to open its word card.","按保存日期浏览图片，点击图片可打开对应单词卡。","保存日ごとに画像を表示し、タップすると単語カードが開きます。"],
["기존에 저장한 사진은 저장 날짜를 확인할 수 없어 ‘저장 날짜 미상’으로 표시합니다. 여러 장 이미지 보관함은 기기에 저장됩니다. 삭제 전 계정에서 전체 백업 완료를 확인하세요.","Older images may show an unknown save date. The multi-image gallery is stored on this device. Back up before uninstalling.","旧图片可能显示保存日期未知。多图片库保存在本设备，卸载前请完成备份。","以前の画像は保存日不明になる場合があります。複数画像は端末に保存されるため、削除前にバックアップしてください。"],
["이 앱은 기존 Wordville과 별도로 설치됩니다. 기존 앱과 그 안의 기록은 그대로 남습니다.","This app installs separately from older Wordville. Existing records remain in the older app.","此应用独立安装于旧版 Wordville，原有记录仍保留在旧版应用中。","旧 Wordville とは別にインストールされ、以前の記録はそのまま残ります。"],
["기존 앱에서 로그인한 뒤 학습 기록을 서버에 저장하고, 기존 이미지를 서버에 복사하세요.","Log in to the old app, save learning progress to the server, then copy your images.","请先在旧版登录，将学习记录与图片保存到服务器。","旧アプリでログインし、学習記録と画像をサーバーに保存してください。"],
["아래에서 같은 계정으로 로그인하세요.","Log in with the same account below.","请在下方使用相同账户登录。","下から同じアカウントでログインしてください。"],
["옮긴 기록과 이미지를 확인할 때까지 기존 앱을 유지하세요.","Keep the old app until you verify transferred records and images.","请在确认数据与图片迁移成功前保留旧版应用。","移行した記録と画像を確認するまで旧アプリを残してください。"],
["로그인하면 단어별 이미지를 서버에 저장하고 다른 기기에서도 불러올 수 있어요. 학습 점수는 현재 기기에 저장됩니다.","Log in to sync word images across devices. Learning scores stay on this device.","登录后可跨设备保存单词图片。学习分数保存在本设备。","ログインすると単語画像を端末間で共有できます。学習スコアはこの端末に保存されます。"],
["☁️ 앱 삭제 대비 백업·복원","☁️ Backup & restore","☁️ 备份与恢复","☁️ バックアップ・復元"],
["로그인 후 학습 진도, 상태, 생각코딩 노트, 단어 이미지, 주민 일정, 마지막 Day 선택을 비공개 서버에 백업합니다. 앱을 삭제하면 기기 데이터는 지워지므로 삭제 전에 백업 성공을 확인하세요.","After login, back up progress, statuses, notes, images, resident schedules and your last Day to a private server. Confirm success before uninstalling.","登录后将学习进度、状态、笔记、图片、居民日程与最后的 Day 备份到私有服务器。卸载前请确认备份成功。","ログイン後、進捗・状態・ノート・画像・住民の予定・最後の Day を非公開サーバーにバックアップします。削除前に成功を確認してください。"],
["기록 변경 시 자동 백업을 시도합니다. 다른 기기의 기록이 있으면 덮어쓰지 않고 합칩니다. 인터넷 연결 및 Wordville 계정이 필요합니다.","Automatic backup is attempted when records change. Records from other devices are combined, not overwritten. Internet and an account are required.","记录变化时尝试自动备份。其他设备的记录会合并而不会被覆盖，需联网并登录。","記録変更時に自動バックアップを試みます。他の端末の記録は上書きせずに統合します。ネット接続とアカウントが必要です。"],
["이 기기의 기존 이미지 서버에 복사","Copy existing images to server","复制本设备旧图片到服务器","端末の既存画像をサーバーにコピー"],
["주민 대화는 준비된 문장으로 진행됩니다.","Resident dialogue uses prepared sentences.","居民对话使用预设句子。","住民との会話には用意された文章を使用します。"],
["앱이 자동 구성한 학습용 대화입니다. 실제 출판사 예문이나 원어민 검수 문장은 아니며, 일부 단어·숙어는 문맥에 따라 수정이 필요할 수 있습니다.","These are automatically composed learning dialogues, not publisher examples or native-reviewed text. Some wording may need correction.","这些学习对话由应用自动组合，并非出版社例句或母语者审校内容。部分用语可能需要修改。","自動生成された学習用会話です。出版社の例文やネイティブによる校閲済みの文章ではなく、修正が必要な場合があります。"],
["Wikimedia Commons의 공개 이미지 검색 결과입니다. 검색 결과가 단어 뜻과 맞는지 확인하세요.","Public image results from Wikimedia Commons. Check whether each matches the word's meaning.","图片来自 Wikimedia Commons 公共搜索结果。请核对图片是否符合词义。","Wikimedia Commons の公開画像です。単語の意味に合うか確認してください。"],
["여러 장 사진은 이 기기에 저장됩니다. 기존 단일 이미지의 서버 동기화와는 별개이므로 앱 데이터를 삭제하기 전에 백업하세요.","Multiple photos are saved on this device, separately from single-image server sync. Back up before deleting app data.","多张照片保存在本设备，与单张图片服务器同步不同。清除应用数据前请备份。","複数画像は端末に保存され、従来の単一画像の同期とは別です。アプリデータの削除前にバックアップしてください。"],
["한 글자는 단어장 옆에 표시됩니다. N은 처음·계속 낯선 경우 모두 포함합니다.","A one-letter status appears beside each word. N includes new and still-unfamiliar words.","单词旁显示单字母状态。N包含初见与仍不熟悉两种情况。","単語の横に1文字で状態を表示します。Nには初見とまだ不慣れな場合が含まれます。"],
["이 단어의 상태 변경 이력","Word status history","单词状态变更记录","単語の状態履歴"],
["상세 노트 작성","Write detailed notes","填写详细笔记","詳細ノートを書く"],
["이 상태 저장","Save this status","保存此状态","この状態を保存"],
["생각코딩 노트","Study notes","学习笔记","学習ノート"],
["저장할 Day","Day to save","要保存的 Day","保存する Day"],
["학습 상태: 미학습","Status: not yet studied","学习状态：未学习","学習状態：未学習"],
["저장 날짜 미상","Saved date unknown","保存日期未知","保存日不明"],
["수영장에 있는 주민","Residents at the pool","泳池里的居民","プールにいる住民"],
["마을","Town","村庄","村"],
["장소","Places","地点","場所"],
["주민","Residents","居民","住民"],
["단어","Words","单词","単語"],
["복습","Review","复习","復習"],
["더보기","More","更多","その他"],
["학습 메뉴","Learning menu","学习菜单","学習メニュー"],
["Wordville 화면 이동","Wordville navigation","Wordville 导航","Wordville ナビゲーション"],
["Wordville 추가 기능","Wordville more features","Wordville 更多功能","Wordville その他の機能"],
["Wordville 주민 만나기","Meet Wordville residents","认识 Wordville 居民","Wordville の住民に会う"],
["메뉴","Menu","菜单","メニュー"],
["화면","screen","页面","画面"],
["마을 주민 12명","12 village residents","12 位村庄居民","村の住民12人"],
["주민을 선택하면 대화하고 관련 영어 단어를 배울 수 있어요.","Choose a resident to talk and learn English words.","选择居民交谈并学习英语单词。","住民を選んで会話し、英単語を学べます。"],
["마을 시간과 주민 움직임","Village time and resident movement","村庄时间和居民行动","村の時間と住民の動き"],
["마을 설정 펼치기","Open village settings","打开村庄设置","村の設定を開く"],
["🏠 장소 둘러보기","🏠 Explore places","🏠 探索地点","🏠 場所を探す"],
["마을의 장소 17곳과 주민의 집 선택하기","Choose from 17 places and residents' homes","选择17个地点和居民住宅","17か所と住民の家から選択"],
["계정과 기록","Account & records","账户与记录","アカウントと記録"],
["기존 학습 기록과 저장 이미지를 안전하게 관리합니다.","Manage existing study records and saved images.","管理现有学习记录与保存的图片。","学習記録と保存画像を管理します。"],
["Day별 생각코딩 노트","Notes by Day","按 Day 分类的笔记","Day 別ノート"],
["나의 영어 문장","My English sentences","我的英语句子","私の英文"],
["기억 이미지 보관함","Memory image gallery","记忆图片库","記憶画像ギャラリー"],
["단어 조합실","Word combinations","单词组合","単語の組み合わせ"],
["개념 도감","Concept collection","概念图鉴","概念図鑑"],
["계정·동기화","Account & sync","账户与同步","アカウント・同期"],
["Wordville · 영어가 쌓이는 마을","Wordville · Learn English in the village","Wordville · 村庄英语学习","Wordville · 村で英語を学ぼう"],
["마을 지도를 불러오는 중입니다…","Loading village map…","正在加载村庄地图…","村の地図を読み込み中…"],
["오늘의 Wordville","Today's Wordville","今日的 Wordville","今日の Wordville"],
["주민들과 만나고, 새로운 단어를 배워요.","Meet residents and learn new words.","与居民交流，学习新单词。","住民と交流して新しい単語を学ぼう。"],
["🏡 마을 전체","🏡 Village map","🏡 村庄地图","🏡 村全体"],
["📍 장소 방문","📍 Visit places","📍 访问地点","📍 場所を訪問"],
["전체 맵","Full map","完整地图","全体マップ"],
["북쪽","North","北部","北"],
["중앙","Center","中央","中央"],
["남쪽","South","南部","南"],
["마을 시간","Village time","村庄时间","村の時間"],
["현재 시간","Current time","当前时间","現在時刻"],
["낮 미리보기","Preview daytime","预览白天","昼をプレビュー"],
["밤 미리보기","Preview nighttime","预览夜晚","夜をプレビュー"],
["주민 생활시간","Resident schedule time","居民日程时间","住民の生活時間"],
["실제 시각","Real time","实际时间","実際の時刻"],
["잠시 멈추기","Pause","暂停","一時停止"],
["다시 움직이기","Resume","继续","再開"],
["Day·페이지 선택해서 이 주민과 공부하기","Choose a Day and page to study with this resident","选择 Day 和页面与该居民学习","Day とページを選んでこの住民と学習"],
["주민과 공부할 단어 선택","Choose words to study with a resident","选择与居民学习的单词","住民と学ぶ単語を選択"],
["Day 선택","Select Day","选择 Day","Day を選択"],
["단어장 페이지 (60개씩)","Vocabulary page (60 each)","单词本页面（每页60个）","単語帳ページ（各60語）"],
["PDF 원본 쪽","Original PDF page","原始 PDF 页码","元の PDF ページ"],
["선택한 범위의 단어","Words in selected range","所选范围的单词","選択範囲の単語"],
["이 범위 단어장 열기","Open this vocabulary page","打开此单词本页面","この単語帳を開く"],
["선택한 단어 카드 열기","Open selected word card","打开所选单词卡","選択した単語カードを開く"],
["선택창 닫기","Close selection","关闭选择窗口","選択画面を閉じる"],
["마을 주민 12명 만나기","Meet 12 residents","认识12位居民","12人の住民に会う"],
["🕒 주민별 24시간 일정 보기·수정","🕒 View/edit 24-hour schedules","🕒 查看/编辑24小时日程","🕒 24時間の予定を確認・編集"],
["주민 선택","Choose resident","选择居民","住民を選択"],
["시간 수정","Edit time","编辑时间","時間を編集"],
["행동","Activity","活动","行動"],
["이 시간 저장","Save this hour","保存此时段","この時間を保存"],
["기본 일정으로","Reset schedule","恢复默认日程","標準の予定に戻す"],
["닫기","Close","关闭","閉じる"],
["마을에서 나눈 대화","Village conversations","村庄对话","村での会話"],
["주민들이 가까이 만나면 대화가 시작됩니다.","Conversations begin when residents meet.","居民相遇时会开始对话。","住民が近づくと会話が始まります。"],
["마을 장소 둘러보기","Explore village places","探索村庄地点","村の場所を探す"],
["아래 버튼으로 장소를 바꿔 보세요. 한 번에 한 장소만 표시됩니다.","Use the buttons below to switch places.","使用下方按钮切换地点。","下のボタンで場所を切り替えます。"],
["운동·휴식","Fitness & relaxation","运动与休闲","運動・休息"],
["먹거리","Food","餐饮","飲食"],
["문화","Culture","文化","文化"],
["자연","Nature","自然","自然"],
["생활","Daily life","生活","生活"],
["여기에서 만날 수 있는 주민","Residents you can meet here","这里可以遇见的居民","ここで会える住民"],
["다른 대화 보기","Another conversation","查看其他对话","別の会話を見る"],
["원하는 단어 선택해 주민과 대화","Choose a word to talk with a resident","选词与居民对话","単語を選んで住民と会話"],
["주민과 단어 대화하기","Practice words with residents","与居民进行单词对话","住民と単語会話"],
["대화할 주민","Resident to talk to","对话居民","会話する住民"],
["Day 범위","Day range","Day 范围","Day 範囲"],
["전체 Day · 모든 단어","All Days · All words","全部 Day · 所有单词","全 Day・すべての単語"],
["영어·한국어 단어 검색","Search English words / Korean meanings","搜索英语单词 / 韩语释义","英単語・韓国語の意味を検索"],
["전체 쪽","All pages","全部页面","すべてのページ"],
["60개 단위 페이지","Pages of 60 words","每页60个单词","60語ごとのページ"],
["학습할 단어","Word to study","学习单词","学習する単語"],
["이 단어로 대화 시작","Start with this word","用此单词开始对话","この単語で会話を開始"],
["선택한 단어 카드 보기","View selected word card","查看所选单词卡","選んだ単語カードを見る"],
["주민과 대화","Talk with a resident","与居民对话","住民と会話"],
["영어로 답변해 보세요","Answer in English","请用英语回答","英語で答えてください"],
["내 답변 보내기","Send my answer","发送回答","回答を送信"],
["답변 예시 보기","View sample answer","查看示例答案","回答例を見る"],
["다음 대화","Next conversation","下一段对话","次の会話"],
["단어 학습","Learn words","学习单词","単語学習"],
["조합실","Combine","组合","組み合わせ"],
["도감","Collection","图鉴","図鑑"],
["나의 단어장","My vocabulary","我的单词本","マイ単語帳"],
["단어장 불러오는 중…","Loading vocabulary…","正在加载单词本…","単語帳を読み込み中…"],
["단어 또는 한국어 뜻 검색","Search words or Korean meanings","搜索单词或韩语释义","単語や韓国語の意味を検索"],
["전체 Day","All Days","全部 Day","すべての Day"],
["내 학습 상태","My learning status","我的学习状态","学習状況"],
["전체 상태","All statuses","全部状态","すべての状態"],
["학습 상태","Learning status","学习状态","学習状態"],
["모든 상태","All statuses","所有状态","すべての状態"],
["N · 처음/매우 낯섦","N · New/very unfamiliar","N · 初见/很陌生","N · 初見/とても不慣れ"],
["R · 회상 안 됨","R · Cannot recall","R · 无法回忆","R · 思い出せない"],
["F · 의미 흐림","F · Meaning unclear","F · 含义模糊","F · 意味が曖昧"],
["X · 단어 혼동","X · Confused with another word","X · 单词混淆","X · 単語を混同"],
["U · 이해 안 됨","U · Not understood","U · 不理解","U · 理解できない"],
["C · 맥락 부족","C · Context unclear","C · 缺乏语境","C · 文脈が不明"],
["✓ · 회상 가능","✓ · Can recall","✓ · 可以回忆","✓ · 思い出せる"],
["Day별 상태 불러오는 중…","Loading Day statuses…","正在加载 Day 状态…","Day の状態を読み込み中…"],
["📝 Day별 노트 모아보기","📝 View notes by Day","📝 按 Day 查看笔记","📝 Day 別ノート"],
["PDF 쪽 필터 해제","Clear PDF page filter","清除 PDF 页码筛选","PDF ページの絞り込みを解除"],
["이전 60개","Previous 60","上60个","前の60語"],
["다음 60개","Next 60","下60个","次の60語"],
["조회할 Day","Select Day to view","选择查看的 Day","表示する Day"],
["Day별 학습 상태 그래프","Learning status by Day","按 Day 统计学习状态","Day 別学習状況"],
["날짜별 상태 기록 추이","Status history by date","按日期查看状态记录","日付別の状態履歴"],
["🖼️ 날짜별 기억 이미지 보관함","🖼️ Memory images by date","🖼️ 按日期整理的记忆图片","🖼️ 日付別の記憶画像"],
["저장 날짜","Saved date","保存日期","保存日"],
["전체 날짜","All dates","全部日期","すべての日付"],
["새로고침","Refresh","刷新","更新"],
["오늘의 복습","Today's review","今日复习","今日の復習"],
["복습 개수","Review count","复习数量","復習数"],
["20개","20 words","20个","20語"],
["40개","40 words","40个","40語"],
["전체","All","全部","すべて"],
["복습 시작","Start review","开始复习","復習開始"],
["한국어 뜻","Korean meaning","韩语释义","韓国語の意味"],
["정답 확인","Check answer","检查答案","答え合わせ"],
["다음 단어","Next word","下一个单词","次の単語"],
["자유 개념 조합실","Free concept combinations","自由概念组合","自由な概念の組み合わせ"],
["단어 2개를 연결하고 직접 개념 이름을 지어 보세요.","Combine two words and name your concept.","组合两个单词并为概念命名。","2つの単語を組み合わせて概念に名前を付けよう。"],
["첫 번째 단어","First word","第一个单词","1つ目の単語"],
["두 번째 단어","Second word","第二个单词","2つ目の単語"],
["나의 개념 이름","My concept name","我的概念名称","概念の名前"],
["내가 만든 문장","My sentence","我写的句子","自分で作った文"],
["주민 일정 관리","Resident schedules","居民日程管理","住民の予定管理"],
["현재 위치로 이동","Go to current location","前往当前位置","現在地へ移動"],
["선택한 두 단어로 영어 문장을 작성하세요.","Write an English sentence using both words.","请用选中的两个单词写一个英语句子。","選んだ2つの単語を使って英文を書いてください。"],
["두 단어를 활용해 문장이나 짧은 글을 작성해 보세요.","Write a sentence or short paragraph using the two words.","用这两个单词写一个句子或短文。","2つの単語を使って文や短い文章を書いてみましょう。"],
["선택한 두 단어로 문장을 작성하세요. Enter를 누르면 줄바꿈됩니다.","Write a sentence using the two chosen words. Press Enter for a new line.","用选中的两个单词写句子。按 Enter 换行。","選んだ2つの単語を使って文を書きましょう。Enterで改行できます。"],
["무작위 선택","Random selection","随机选择","ランダム選択"],
["도감에 저장 · +15 XP","Save to collection · +15 XP","保存至图鉴 · +15 XP","図鑑に保存 · +15 XP"],
["나의 개념 도감","My concept collection","我的概念图鉴","マイ概念図鑑"],
["기존 앱의 기록 이어받기","Transfer records from old app","迁移旧版记录","旧アプリの記録を引き継ぐ"],
["이메일","Email","邮箱","メールアドレス"],
["비밀번호","Password","密码","パスワード"],
["로그인","Log in","登录","ログイン"],
["회원가입","Sign up","注册","新規登録"],
["로그아웃","Log out","退出登录","ログアウト"],
["서버 연결 확인 중","Checking server connection","正在检查服务器连接","サーバー接続を確認中"],
["로그인 후 백업 상태 확인","Check backup after login","登录后检查备份","ログイン後にバックアップを確認"],
["☁️ 지금 전체 백업","☁️ Back up everything","☁️ 立即完整备份","☁️ 今すぐ全件バックアップ"],
["↩️ 서버에서 전체 복원","↩️ Restore from server","↩️ 从服务器完整恢复","↩️ サーバーから全件復元"],
["🧹 서버의 예전 사진 파일 정리","🧹 Clean up old photo files on server","🧹 清理服务器上的旧照片文件","🧹 サーバーの古い写真ファイルを整理"],
["사진은 용량을 줄인 사본으로 서버에 저장하고, 이 기기에는 원본을 그대로 둡니다. 도중에 앱을 나가도 다음에 이어서 올립니다.","Photos are stored on the server as smaller copies; the originals stay on this device. If you leave the app midway, the upload continues next time.","照片以较小的副本保存到服务器，原图保留在本设备。中途离开应用，下次会继续上传。","写真は容量を減らしたコピーをサーバーに保存し、元の写真はこの端末に残します。途中でアプリを離れても、次回続きからアップロードします。"],
["백업 준비 중…","Preparing backup…","正在准备备份…","バックアップ準備中…"],
["기억 이미지 여러 장 선택 · 각 5MB 이하","Select memory images · Up to 5 MB each","选择多张记忆图片 · 每张不超过5MB","記憶画像を複数選択・各5MB以下"],
["뜻 보기","Show meaning","显示释义","意味を表示"],
["뜻 숨기기","Hide meaning","隐藏释义","意味を隠す"],
["🔎 이미지 검색","🔎 Image search","🔎 图片搜索","🔎 画像検索"],
["🔎 이 단어 이미지 검색","🔎 Search images for this word","🔎 搜索该单词的图片","🔎 この単語の画像を検索"],
["🖼️ 날짜별 이미지 모아보기","🖼️ View images by date","🖼️ 按日期查看图片","🖼️ 日付別の画像を見る"],
["이미지 검색어 (수정 가능)","Image search term (editable)","图片搜索词（可修改）","画像検索語（変更可）"],
["검색","Search","搜索","検索"],
["나의 기억 이미지","My memory images","我的记忆图片","マイ記憶画像"],
["저장된 이미지 확인 중…","Checking saved images…","正在检查已保存图片…","保存画像を確認中…"],
["선택 이미지 삭제","Delete selected image","删除所选图片","選択した画像を削除"],
["기본 이미지 서버에 저장","Save primary image to server","将主图片保存到服务器","代表画像をサーバーに保存"],
["📌 상태 체크","📌 Mark status","📌 标记状态","📌 状態を記録"],
["📝 생각코딩 노트","📝 Study notes","📝 学习笔记","📝 学習ノート"],
["학습 완료 · 복습 예약","Complete · Schedule review","完成学习 · 安排复习","学習完了・復習予約"],
["학습 상태 체크","Check learning status","检查学习状态","学習状態を記録"],
["상태를 적용할 Day","Day for this status","选择状态所属 Day","状態を適用する Day"],
["지금 상태를 선택하세요","Select your current status","选择当前状态","現在の状態を選択"],
["처음/매우 낯섦","New/very unfamiliar","初见/很陌生","初見/とても不慣れ"],
["회상 안 됨","Cannot recall","无法回忆","思い出せない"],
["의미 흐림","Meaning unclear","含义模糊","意味が曖昧"],
["단어 혼동","Word confusion","单词混淆","単語の混同"],
["이해 안 됨","Not understood","不理解","理解できない"],
["맥락 부족","Missing context","缺乏语境","文脈不足"],
["회상 가능","Can recall","可以回忆","思い出せる"],
["원인 빠른 선택","Quick reason selection","快速选择原因","理由をすぐに選択"],
["직접 입력","Enter manually","手动输入","手動入力"],
["상태를 확인한 날짜·시간","Status date/time","状态日期和时间","状態確認の日時"],
["변경 원인 / 상황 메모","Reason / situation note","原因 / 情况备注","理由・状況メモ"],
["개요 영역","Overview","概述","概要"],
["주제 영역","Topic","主题","テーマ"],
["범주 영역","Category","类别","分類"],
["필기 영역","Notes","笔记","メモ"],
["의견 영역","Thoughts","想法","意見"],
["요약 영역","Summary","总结","要約"],
["점검 영역","Checklist","检查项","確認項目"],
["반복 학습","Repeated study","重复学习","反復学習"],
["🕒 날짜·시간 삽입","🕒 Insert date/time","🕒 插入日期和时间","🕒 日時を挿入"],
["상태 체크하기","Save status","保存状态","状態を記録"],
["이 Day 노트 저장","Save this Day's notes","保存此 Day 笔记","この Day のノートを保存"],
["수영장","Swimming pool","游泳池","プール"],
["목장","Ranch","牧场","牧場"],
["헬스장","Gym","健身房","ジム"],
["햄버거 가게","Burger shop","汉堡店","ハンバーガー店"],
["아이스크림 가게","Ice cream shop","冰淇淋店","アイスクリーム店"],
["펍","Pub","酒吧","パブ"],
["미술관","Art museum","美术馆","美術館"],
["식물원","Botanical garden","植物园","植物園"],
["카페","Cafe","咖啡馆","カフェ"],
["서점","Bookstore","书店","書店"],
["진료소","Clinic","诊所","診療所"],
["도서관","Library","图书馆","図書館"],
["음악 작업실","Music studio","音乐工作室","音楽スタジオ"],
["시장","Market","市场","市場"],
["마을 광장","Town square","村庄广场","村の広場"],
["공방","Workshop","工坊","工房"],
["공원","Park","公园","公園"],
["집","Home","家","家"],
["주민의 집","Homes","居民之家","住民の家"],
["방문할 집","Choose a home","选择要访问的家","訪問する家を選択"],
["독서와 과외의 방","Reading and tutoring room","阅读与辅导室","読書と勉強の部屋"],
["장소 그림을 표시하지 못했습니다. 다른 장소를 선택하거나 다시 실행해 주세요.","Could not display venue artwork. Choose another place or reopen the app.","无法显示地点画面，请选择其他地点或重新打开应用。","場所の画像を表示できません。別の場所を選ぶか、アプリを再起動してください。"],
["주민의 휴식·수면·개인 생활 공간입니다.","A private space where residents rest, sleep and spend time.","居民休息、睡觉和生活的私人空间。","住民が休息・睡眠・生活する個人の空間です。"],
["동물을 돌보고 목장 생활을 체험해요.","Care for animals and experience ranch life.","照顾动物，体验牧场生活。","動物の世話をして牧場生活を体験します。"],
["운동 기구를 살펴보고 함께 운동해요.","Explore fitness equipment and work out together.","查看健身器材并一起锻炼。","運動器具を見て一緒に運動します。"],
["메뉴를 고르고 주문을 연습해요.","Choose from the menu and practice ordering.","挑选菜单并练习点餐。","メニューを選んで注文の練習をします。"],
["맛을 고르고 재고를 물어봐요.","Choose a flavor and ask what is available.","选择口味并询问库存。","味を選び、在庫を尋ねます。"],
["음료를 주문하고 모임 시간을 정해요.","Order drinks and arrange a meeting time.","点饮料并约定聚会时间。","飲み物を注文して待ち合わせ時間を決めます。"],
["전시를 감상하고 작품에 대해 이야기해요.","Enjoy exhibitions and talk about art.","参观展览并讨论艺术作品。","展示を鑑賞し、作品について話します。"],
["식물을 관찰하고 관리 방법을 배워요.","Observe plants and learn how to care for them.","观察植物并学习养护方法。","植物を観察し、育て方を学びます。"],
["음료를 주문하고 학습 약속을 잡아요.","Order drinks and make study plans.","点饮品并约定学习计划。","飲み物を注文し、勉強の約束をします。"],
["책을 둘러보고 구매에 관한 표현을 익혀요.","Browse books and practice shopping expressions.","浏览书籍并练习购物表达。","本を見て、買い物の表現を練習します。"],
["진료 예약과 접수 상황을 연습해요.","Practice medical appointments and check-in conversations.","练习预约和就诊登记。","診療予約と受付の会話を練習します。"],
["책을 읽고 반납 기한을 확인해요.","Read books and check return deadlines.","阅读并确认还书期限。","本を読んで返却期限を確認します。"],
["악기와 녹음 장비를 살펴봐요.","Explore musical instruments and recording equipment.","查看乐器和录音设备。","楽器と録音機材を見てみます。"],
["물건 가격을 물어보고 장을 봐요.","Ask about prices and shop for groceries.","询问价格并购买食材。","商品の値段を尋ねて買い物をします。"],
["주민들을 만나고 마을 행사에 참여해요.","Meet residents and join village events.","与居民见面并参加村庄活动。","住民に会って村のイベントに参加します。"],
["직접 물건을 만들고 수리 방법을 배워요.","Make items and learn how to repair them.","制作物品并学习维修方法。","物を作り、修理方法を学びます。"],
["산책하거나 야외 활동을 즐겨요.","Take a walk or enjoy outdoor activities.","散步或参加户外活动。","散歩や屋外活動を楽しみます。"],
["책상과 책장, 침대와 소파가 있는 페니의 개인 생활 공간입니다. 가구를 누르면 주변으로 이동합니다.","Penny's home has a desk, bookshelves, a bed and a sofa. Tap furniture to walk nearby.","佩妮的家有书桌、书架、床和沙发。点按家具可走到附近。","ペニーの家には机・本棚・ベッド・ソファがあります。家具をタップすると近くに移動します。"],
["충돌 영역","Collision areas","碰撞区域","当たり判定領域"],
["현재 위치","Current location","当前位置","現在位置"],
["🚪 마을로 나가기","🚪 Return to village","🚪 返回村庄","🚪 村に戻る"],
["수정","Edit","编辑","編集"],
["저장","Save","保存","保存"],
["취소","Cancel","取消","キャンセル"],
["다음 →","Next →","下一页 →","次へ →"],
["← 이전","← Previous","← 上一页","← 前へ"],
["이 이미지 저장","Save this image","保存此图片","この画像を保存"],
["이디엄","Idioms","习语","イディオム"],
["준비된 영어 대화 10개를 사용합니다. 사용자가 입력한 답변은 AI 채점 또는 서버 전송 없이 예시와 비교합니다.","Uses 10 prepared dialogues; answers are compared with examples, not AI-graded or sent to a server.","使用10段预设对话；回答只与示例比较，不会经过AI评分或上传。","用意された10件の会話例を使用し、回答はAI採点や送信をせず例と比較します。"],
["주민 설명은 준비된 예문과 규칙으로 구성됩니다.","Resident explanations use prepared examples and rules.","居民说明使用预设例句和规则。","住民の説明には用意された例文と規則を使います。"],
["단어장을 불러오지 못했습니다. 인터넷 연결이 필요하지 않은 앱 내 단어장 파일을 확인해 주세요.","Could not load the offline vocabulary file.","无法加载应用内的离线词库文件。","オフライン単語帳を読み込めませんでした。"],
["영어 답변을 먼저 입력해 주세요.","Enter an English answer first.","请先输入英语回答。","先に英語で回答を入力してください。"],
["답변 예시를 표시했습니다.","Sample answer shown.","已显示示例答案。","回答例を表示しました。"],
["예시 답변을 표시했습니다.","Sample answer shown.","已显示示例答案。","回答例を表示しました。"],
["이미지 검색 결과 페이지 이동","Image results pages","图片搜索结果分页","画像検索結果のページ移動"],
["검색 결과가 없습니다.","No results found.","没有搜索结果。","検索結果がありません。"],
["이번 복습을 마쳤어요.","Review complete.","本次复习已完成。","今回の復習が終わりました。"],
["학습 상태를 선택하세요.","Select a learning status.","请选择学习状态。","学習状態を選んでください。"],
["처음 또는 계속 낯섦","New or still unfamiliar","初见或仍很陌生","初見またはまだ不慣れ"],
["봤지만·반복해도·잊어서 뜻이 안 남","Seen before but cannot remember","见过或重复学习但无法记住","見たことがあるが思い出せない"],
["어렴풋이 알지만 정확하지 않음","Vague or imprecise meaning","大致知道但不准确","なんとなく分かるが不正確"],
["비슷한 단어와 의미가 섞임","Mixed up with similar words","与相似单词混淆","似た単語と混同する"],
["뜻의 개념 자체가 이해되지 않음","Meaning itself not understood","不理解意思本身","意味そのものが理解できない"],
["번역은 알지만 쓰임이 와닿지 않음","Know the translation but not the usage","知道翻译但不了解用法","訳は分かるが使い方が分からない"],
["지금은 뜻을 스스로 떠올릴 수 있음","Can recall the meaning now","现在可以自行回忆释义","今は意味を思い出せる"],
["이 기기에만 있음","Only on this device","仅在此设备","この端末のみ"],
["공용 이미지","Shared image","共享图片","共有画像"],
["이 이미지를 공용 보관함에 올리기","Add this image to the shared library","将此图片添加到共享图库","この画像を共有ライブラリに追加"],
["공용 보관함 · 모든 기기에서 같은 이미지를 봅니다. 추가하거나 삭제하면 모든 기기에 반영됩니다.","Shared library · Every device shows the same images. Adding or deleting one changes every device.","共享图库 · 所有设备显示相同的图片。添加或删除会同步到所有设备。","共有ライブラリ・すべての端末で同じ画像を表示します。追加や削除はすべての端末に反映されます。"],
["‘이 기기에만 있음’ 이미지는 아직 올라가지 않은 이미지입니다. 인터넷에 연결되면 자동으로 공용 보관함에 올라갑니다.","Images marked “Only on this device” have not been uploaded yet. They are added to the shared library automatically once you are online.","标有“仅在此设备”的图片尚未上传。联网后会自动添加到共享图库。","「この端末のみ」の画像はまだアップロードされていません。オンラインになると自動で共有ライブラリに追加されます。"],
["공용 보관함 이미지는 로그인하지 않아도 모든 기기에서 같이 보입니다. ‘이 기기에만 있음’ 이미지는 인터넷에 연결되면 자동으로 올라갑니다.","Shared library images appear on every device without signing in. Images marked “Only on this device” are uploaded automatically once you are online.","共享图库的图片无需登录即可在所有设备上显示。标有“仅在此设备”的图片联网后会自动上传。","共有ライブラリの画像は、ログインなしですべての端末に表示されます。「この端末のみ」の画像はオンラインになると自動でアップロードされます。"],
["로그인 없이 모든 기기에서 공유 중","Shared on every device without signing in","无需登录，所有设备共享中","ログインなしで全端末と共有中"],
["로그인됨 · 모든 기기에서 공유 중","Signed in · Shared on every device","已登录 · 所有设备共享中","ログイン済み・全端末と共有中"],
["🔄 모든 기기에서 같은 기록","🔄 The same records on every device","🔄 所有设备使用相同记录","🔄 すべての端末で同じ記録"],
["로그인하지 않아도 학습 기록, 노트, 문장, 설정, 사진을 서버에 저장하고 다른 기기에서 그대로 불러옵니다. 앱 주소를 아는 사람은 누구나 이 기록을 볼 수 있으니 개인정보는 적지 마세요.","Your progress, notes, sentences, settings and photos are saved on the server and loaded on other devices, even without signing in. Anyone who knows the app address can see them, so do not write personal information.","即使不登录，学习记录、笔记、句子、设置和照片也会保存到服务器，并可在其他设备上直接加载。知道应用地址的人都能看到这些记录，请勿填写个人信息。","ログインしなくても、学習記録・ノート・文章・設定・写真をサーバーに保存し、他の端末でそのまま読み込みます。アプリのアドレスを知っている人は誰でも見られるため、個人情報は書かないでください。"],
["🔄 지금 저장하고 불러오기","🔄 Save and load now","🔄 立即保存并加载","🔄 今すぐ保存して読み込む"]
];
const dictionary=new Map();
for(const row of lines){
 if(dictionary.has(row[0]))throw Error('Duplicate UI translation: '+row[0]);
 dictionary.set(row[0],{en:row[1],'zh-CN':row[2],ja:row[3]});
}
const patterns=[
 [/^총 ([\d,]+)개$/,m=>({en:'Total '+m[1]+' words','zh-CN':'共 '+m[1]+' 个单词',ja:'全 '+m[1]+' 語'})],
 [/^(Day \d+|전체 Day) · (\d+)개 \| 체크 (\d+) · 미기록 (\d+) · ✓ (\d+)개$/,m=>({en:m[1].replace('전체 Day','All Days')+' · '+m[2]+' words | Checked '+m[3]+' · Unrecorded '+m[4]+' · ✓ '+m[5], 'zh-CN':m[1].replace('전체 Day','全部 Day')+' · '+m[2]+' 个词 | 已标记 '+m[3]+' · 未记录 '+m[4]+' · ✓ '+m[5], ja:m[1].replace('전체 Day','全 Day')+' · '+m[2]+' 語 | 記録 '+m[3]+' · 未記録 '+m[4]+' · ✓ '+m[5]})],
 [/^(.+)의 이야기$/,m=>{const n=dictionary.get(m[1]);if(!n)return null;return {en:n.en+"'s story",'zh-CN':n['zh-CN']+'的故事',ja:n.ja+'の話'};}],
 [/^(.+)의 집$/,m=>{const n=dictionary.get(m[1]);if(!n)return null;return {en:n.en+"'s home",'zh-CN':n['zh-CN']+'的家',ja:n.ja+'の家'};}],
 [/^(.+) 현재 장소로 이동$/,m=>{const n=dictionary.get(m[1]);if(!n)return null;return {en:'Find '+n.en,'zh-CN':'前往'+n['zh-CN']+'的位置',ja:n.ja+'の現在地へ移動'};}],
 [/^(.+) 주민 선택 · 자화상 터치 시 위치 이동$/,m=>{const n=dictionary.get(m[1]);if(!n)return null;return {en:'Select '+n.en+' · Tap portrait to find location','zh-CN':'选择'+n['zh-CN']+' · 点击头像查看位置',ja:n.ja+'を選択・肖像をタップして位置へ移動'};}],
 [/^(\d+) XP · (\d+) coins$/,m=>({en:m[0],'zh-CN':m[1]+' XP · '+m[2]+' 金币',ja:m[1]+' XP · '+m[2]+' コイン'})],
 [/^(\d+)개$/,m=>({en:m[1]+' items','zh-CN':m[1]+' 个',ja:m[1]+' 件'})],
 [/^(\d+) XP · (\d+) 코인$/,m=>({en:m[1]+' XP · '+m[2]+' coins','zh-CN':m[1]+' XP · '+m[2]+' 金币',ja:m[1]+' XP · '+m[2]+' コイン'})],
 [/^(\d+)번의 대화$/,m=>({en:m[1]+' conversations','zh-CN':m[1]+' 次对话',ja:m[1]+' 回の会話'})],
 [/^(\d+) \/ (\d+)곳$/,m=>({en:m[1]+' / '+m[2]+' places','zh-CN':m[1]+' / '+m[2]+' 个地点',ja:m[1]+' / '+m[2]+' か所'})],
 [/^영어 대화 예시 (\d+)개 펼치기$/,m=>({en:'Show '+m[1]+' English dialogue examples','zh-CN':'展开 '+m[1]+' 个英语对话示例',ja:'英会話例 '+m[1]+' 件を開く'})],
 [/^검색 결과 (\d+)개 · PDF 수록 순서 · 한 페이지 60개$/,m=>({en:m[1]+' results · PDF order · 60 per page','zh-CN':m[1]+' 个结果 · PDF顺序 · 每页60个',ja:'検索結果 '+m[1]+' 件・PDF順・1ページ60語'})],
 [/^공용 이미지 (\d+)장 · 모든 기기에서 로그인 없이 같은 이미지를 봅니다\.$/,m=>({en:m[1]+' shared images · Every device shows the same images without signing in.','zh-CN':'共享图片 '+m[1]+' 张 · 所有设备无需登录即可看到相同的图片。',ja:'共有画像 '+m[1]+' 枚・すべての端末でログインなしに同じ画像を表示します。'})],
 [/^저장된 기억 이미지 (\d+)장 · 최대 5MB\/장$/,m=>({en:m[1]+' saved memory images · Up to 5 MB each','zh-CN':'已保存 '+m[1]+' 张记忆图片 · 每张最多5MB',ja:'保存済み画像 '+m[1]+' 枚・各5MBまで'})],
 [/^(\d+) \/ (\d+) 쪽$/,m=>({en:'Page '+m[1]+' / '+m[2],'zh-CN':'第 '+m[1]+' / '+m[2]+' 页',ja:m[1]+' / '+m[2]+' ページ'})],
 [/^PDF 원본 (\d+)쪽 단어만 표시 중$/,m=>({en:'Showing words on original PDF page '+m[1],'zh-CN':'仅显示原 PDF 第 '+m[1]+' 页的单词',ja:'元の PDF '+m[1]+' ページの単語を表示中'})],
 [/^선택 가능한 단어 (\d+)개 · 현재 페이지 (\d+)개$/,m=>({en:m[1]+' available words · '+m[2]+' on this page','zh-CN':'可选单词 '+m[1]+' 个 · 当前页 '+m[2]+' 个',ja:'選択可能 '+m[1]+' 語・このページ '+m[2]+' 語'})],
 [/^(\d+)개 이미지 · (.+) 페이지 · 각 이미지의 이용 허가를 확인하세요\.$/,m=>({en:m[1]+' images · '+m[2]+' pages · Check image licenses.','zh-CN':m[1]+' 张图片 · '+m[2]+' 页 · 请确认许可。',ja:m[1]+' 枚・'+m[2]+' ページ・ライセンスを確認してください。'})]
];
let current='ko';
try{const stored=localStorage.getItem(KEY);if(LANGS.includes(stored))current=stored;}catch{}
function translateText(text,lang=current){
 if(lang==='ko'||!LANGS.includes(lang))return text;
 const input=String(text);
 const core=input.trim();
 if(!core)return input;
 const entry=dictionary.get(core);
 let value=entry?.[lang];
 if(!value)for(const [regex,fn] of patterns){
  const match=core.match(regex);
  if(match){value=fn(match)?.[lang];if(value)break;}
 }
 if(!value)return input; // English vocabulary, original Korean meanings and user data must not be machine-rewritten.
 return input.slice(0,input.indexOf(core))+value+input.slice(input.indexOf(core)+core.length);
}
const api={translate:translateText,get language(){return current;},languages:[...LANGS],setLanguage};
globalThis.WordvilleI18n=api;
if(typeof document==='undefined')return;
const skip='script,style,textarea,option[data-i18n-ignore],[contenteditable],[data-i18n-ignore],#detail-word,#detail-meaning,#detail-translation,#detail-example,#question,#answer-result,#connection,#concepts,.word strong,.wv-word-meaning,.example-en,.example-context,#resident-english,#resident-korean';
const textCache=new WeakMap(),attrCache=new WeakMap();
const attributes=['placeholder','title','aria-label','alt'];
function ignored(node){return !!node?.parentElement?.closest(skip);}
function translateNode(node){
 if(ignored(node))return;
 const value=node.nodeValue||'';
 const cached=textCache.get(node);
 const original=cached&&cached.displayed===value?cached.original:value;
 const displayed=translateText(original);
 textCache.set(node,{original,displayed});
 if(value!==displayed)node.nodeValue=displayed;
}
function translateAttributes(el){
 if(el.matches(skip)||el.closest('[data-i18n-ignore]'))return;
 let cache=attrCache.get(el);
 if(!cache){cache={};attrCache.set(el,cache);}
 for(const attr of attributes){
  if(!el.hasAttribute(attr))continue;
  const value=el.getAttribute(attr);
  const old=cache[attr];
  const original=old&&old.displayed===value?old.original:value;
  const displayed=translateText(original);
  cache[attr]={original,displayed};
  if(displayed!==value)el.setAttribute(attr,displayed);
 }
}
function walk(node){
 if(node.nodeType===3){translateNode(node);return;}
 if(node.nodeType!==1)return;
 const el=node;
 if(el.matches(skip)||el.closest('[data-i18n-ignore]'))return;
 translateAttributes(el);
 for(const child of el.childNodes)walk(child);
}
function refresh(){
 document.documentElement.lang=current;
 if(document.body)walk(document.body);
 document.title=translateText('Wordville · 영어가 쌓이는 마을');
 const label=document.getElementById('wv-language-trigger-label');
 if(label)label.textContent='🌐 '+SHORT[current];
 document.querySelectorAll('[data-wv-locale]').forEach(button=>{
  const active=button.dataset.wvLocale===current;
  button.setAttribute('aria-checked',String(active));
  const mark=button.querySelector('.wv-language-check');
  if(mark)mark.textContent=active?'✓':'';
 });
}
function setLanguage(lang){
 if(!LANGS.includes(lang))return false;
 current=lang;
 try{localStorage.setItem(KEY,current);}catch{}
 refresh();
 document.dispatchEvent(new CustomEvent('wordville-language-changed',{detail:{language:current}}));
 return true;
}
function mount(){
 if(document.getElementById('wv-language-trigger'))return;
 const header=document.querySelector('body > header');
 if(!header)return;
 const trigger=document.createElement('button');
 trigger.type='button';trigger.id='wv-language-trigger';trigger.className='wv-language-trigger';
 trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls','wv-language-dialog');
 trigger.setAttribute('aria-label','언어 선택');
 const label=document.createElement('span');label.id='wv-language-trigger-label';trigger.append(label);
 const dialog=document.createElement('dialog');dialog.id='wv-language-dialog';dialog.className='wv-language-dialog';
 dialog.setAttribute('aria-labelledby','wv-language-heading');
 const heading=document.createElement('h2');heading.id='wv-language-heading';heading.textContent='언어 선택';
 const hint=document.createElement('p');hint.textContent='단어의 뜻은 기기 내 번역으로 표시합니다. 처음 사용할 때 언어팩 다운로드가 필요할 수 있습니다. 원본 학습 데이터와 기록은 유지됩니다.';
 const options=document.createElement('div');options.className='wv-language-options';options.setAttribute('role','radiogroup');
 for(const lang of LANGS){
  const b=document.createElement('button');b.type='button';b.dataset.wvLocale=lang;b.setAttribute('role','radio');
  const name=document.createElement('span');name.textContent=NAMES[lang];name.setAttribute('data-i18n-ignore','');
  const check=document.createElement('span');check.className='wv-language-check';check.setAttribute('aria-hidden','true');
  b.append(name,check);b.addEventListener('click',()=>{setLanguage(lang);dialog.close();trigger.focus();});
  options.append(b);
 }
 const close=document.createElement('button');close.type='button';close.className='wv-language-close';close.textContent='닫기';
 close.addEventListener('click',()=>dialog.close());
 dialog.append(heading,hint,options,close);
 const balance=header.querySelector('#balance');
 header.insertBefore(trigger,balance||null);
 document.body.append(dialog);
 trigger.addEventListener('click',()=>{
  if(!dialog.open){refresh();dialog.showModal();}
 });
 const observer=new MutationObserver(records=>{
  for(const record of records){
   if(record.type==='characterData')translateNode(record.target);
   else if(record.type==='attributes')translateAttributes(record.target);
   else for(const n of record.addedNodes)walk(n);
  }
 });
 observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attributes});
 refresh();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});
else mount();
})();
