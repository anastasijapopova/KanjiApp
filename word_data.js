/* word_data.js — extra multi-kanji words for the Mindmap page's "Words" tab
   dictionary, on top of the ones already pulled from KANJI_EXAMPLES.
   Same tuple shape as KANJI_EXAMPLES entries: [reading, word, meaning].
   Curated common JLPT N5–N3 vocabulary, grouped by topic for readability —
   the grouping has no effect on the app, it's just for editing sanity. */
const WORD_DATA_EXTRA = [
  // Time & calendar
  ["あした", "明日", "tomorrow"],
  ["あさって", "明後日", "day after tomorrow"],
  ["おととい", "一昨日", "day before yesterday"],
  ["こんしゅう", "今週", "this week"],
  ["せんしゅう", "先週", "last week"],
  ["らいしゅう", "来週", "next week"],
  ["こんげつ", "今月", "this month"],
  ["せんげつ", "先月", "last month"],
  ["ことし", "今年", "this year"],
  ["きょねん", "去年", "last year"],
  ["らいねん", "来年", "next year"],
  ["まいしゅう", "毎週", "every week"],
  ["まいつき", "毎月", "every month"],
  ["まいとし", "毎年", "every year"],
  ["ごぜん", "午前", "morning, AM"],
  ["ごご", "午後", "afternoon, PM"],
  ["じかん", "時間", "time, hours"],
  ["しゅうまつ", "週末", "weekend"],
  ["たんじょうび", "誕生日", "birthday"],

  // Family
  ["かぞく", "家族", "family"],
  ["りょうしん", "両親", "parents"],
  ["きょうだい", "兄弟", "siblings"],
  ["おとうさん", "お父さん", "father (polite)"],
  ["おかあさん", "お母さん", "mother (polite)"],
  ["むすこ", "息子", "son"],
  ["そふ", "祖父", "grandfather"],
  ["そぼ", "祖母", "grandmother"],

  // People
  ["ともだち", "友達", "friend"],
  ["せんせい", "先生", "teacher"],
  ["がくせい", "学生", "student"],
  ["かいしゃいん", "会社員", "office worker"],
  ["いしゃ", "医者", "doctor"],

  // Places
  ["がっこう", "学校", "school"],
  ["かいしゃ", "会社", "company"],
  ["びょういん", "病院", "hospital"],
  ["としょかん", "図書館", "library"],
  ["ぎんこう", "銀行", "bank"],
  ["ゆうびんきょく", "郵便局", "post office"],
  ["くうこう", "空港", "airport"],
  ["こうえん", "公園", "park"],
  ["きょうしつ", "教室", "classroom"],
  ["へや", "部屋", "room"],
  ["だいどころ", "台所", "kitchen"],
  ["げんかん", "玄関", "entryway"],

  // Food
  ["あさごはん", "朝ご飯", "breakfast"],
  ["ひるごはん", "昼ご飯", "lunch"],
  ["ばんごはん", "晩ご飯", "dinner"],
  ["りょうり", "料理", "cooking, dish"],
  ["やさい", "野菜", "vegetable"],
  ["くだもの", "果物", "fruit"],
  ["のみもの", "飲み物", "drink"],
  ["たべもの", "食べ物", "food"],
  ["べんとう", "弁当", "boxed lunch"],

  // Verbs (dictionary form)
  ["たべる", "食べる", "to eat"],
  ["のむ", "飲む", "to drink"],
  ["みる", "見る", "to see, watch"],
  ["きく", "聞く", "to hear, listen, ask"],
  ["はなす", "話す", "to speak"],
  ["よむ", "読む", "to read"],
  ["かく", "書く", "to write"],
  ["かう", "買う", "to buy"],
  ["うる", "売る", "to sell"],
  ["いく", "行く", "to go"],
  ["くる", "来る", "to come"],
  ["かえる", "帰る", "to go home"],
  ["でる", "出る", "to go out, leave"],
  ["はいる", "入る", "to enter"],
  ["すわる", "座る", "to sit"],
  ["たつ", "立つ", "to stand"],
  ["あるく", "歩く", "to walk"],
  ["はしる", "走る", "to run"],
  ["およぐ", "泳ぐ", "to swim"],
  ["ねる", "寝る", "to sleep"],
  ["おきる", "起きる", "to wake up, get up"],
  ["はたらく", "働く", "to work"],
  ["やすむ", "休む", "to rest"],
  ["まつ", "待つ", "to wait"],
  ["つかう", "使う", "to use"],
  ["つくる", "作る", "to make"],
  ["あける", "開ける", "to open"],
  ["しめる", "閉める", "to close"],
  ["はじまる", "始まる", "to begin"],
  ["おわる", "終わる", "to end"],
  ["わかる", "分かる", "to understand"],
  ["しる", "知る", "to know"],
  ["おぼえる", "覚える", "to memorize"],
  ["わすれる", "忘れる", "to forget"],
  ["おしえる", "教える", "to teach"],
  ["ならう", "習う", "to learn"],
  ["べんきょうする", "勉強する", "to study"],

  // Adjectives
  ["あたらしい", "新しい", "new"],
  ["ふるい", "古い", "old"],
  ["たかい", "高い", "expensive, tall"],
  ["やすい", "安い", "cheap"],
  ["たのしい", "楽しい", "fun"],
  ["むずかしい", "難しい", "difficult"],
  ["やさしい", "易しい", "easy"],
  ["いそがしい", "忙しい", "busy"],
  ["げんき", "元気", "healthy, energetic"],
  ["ゆうめい", "有名", "famous"],
  ["べんり", "便利", "convenient"],
  ["たいせつ", "大切", "important"],
  ["すき", "好き", "likeable, fond of"],
  ["きらい", "嫌い", "dislikeable"],

  // Weather & nature
  ["てんき", "天気", "weather"],
  ["はれ", "晴れ", "clear weather"],
  ["くもり", "曇り", "cloudy weather"],

  // Objects
  ["でんわ", "電話", "telephone"],
  ["しんぶん", "新聞", "newspaper"],
  ["おんがく", "音楽", "music"],
  ["えいが", "映画", "movie"],
  ["しゃしん", "写真", "photo"],
  ["じてんしゃ", "自転車", "bicycle"],
  ["でんしゃ", "電車", "train"],
  ["ひこうき", "飛行機", "airplane"],
  ["にもつ", "荷物", "luggage"],
  ["さいふ", "財布", "wallet"],
  ["めがね", "眼鏡", "glasses"],

  // School & work
  ["しゅくだい", "宿題", "homework"],
  ["しけん", "試験", "exam"],
  ["じゅぎょう", "授業", "class, lesson"],
  ["きょうかしょ", "教科書", "textbook"],
  ["じしょ", "辞書", "dictionary"],
  ["しつもん", "質問", "question"],
  ["しごと", "仕事", "work, job"],
  ["かいぎ", "会議", "meeting"],
  ["きゅうりょう", "給料", "salary"],

  // Colors
  ["あかい", "赤い", "red"],
  ["あおい", "青い", "blue"],
  ["しろい", "白い", "white"],
  ["くろい", "黒い", "black"],
  ["きいろい", "黄色い", "yellow"],
  ["みどりいろ", "緑色", "green (color)"],

  // Health & body
  ["はいしゃ", "歯医者", "dentist"],
  ["ずつう", "頭痛", "headache"],
  ["たいちょう", "体調", "physical condition"],
  ["びょうき", "病気", "illness"],
  ["やっきょく", "薬局", "pharmacy"],

  // Numbers, portions, position
  ["はんぶん", "半分", "half"],
  ["いっしょ", "一緒", "together"],
  ["みぎがわ", "右側", "right side"],
  ["ひだりがわ", "左側", "left side"],
  ["しき", "四季", "the four seasons"],
  ["なんじ", "何時", "what time"],
  ["なんにん", "何人", "how many people"],
  ["ぜんぶ", "全部", "all, everything"],
  ["いちばん", "一番", "the most, number one"],
  ["さいしょ", "最初", "the first, beginning"],
  ["さいご", "最後", "the last, the end"],

  // Shopping & money
  ["かいもの", "買い物", "shopping"],
  ["ねだん", "値段", "price"],
  ["おかね", "お金", "money"],
  ["おみせ", "お店", "store, shop"],
  ["てんいん", "店員", "shop clerk"],

  // Clothing
  ["ようふく", "洋服", "Western clothes"],
  ["きもの", "着物", "kimono"],
  ["くつした", "靴下", "socks"],

  // Hobbies & leisure
  ["しゅみ", "趣味", "hobby"],
  ["やきゅう", "野球", "baseball"],
  ["りょこう", "旅行", "travel"],
  ["さんぽ", "散歩", "walk, stroll"],
  ["うんどう", "運動", "exercise"],
  ["はなび", "花火", "fireworks"],

  // Feelings & state
  ["しんぱい", "心配", "worry"],
  ["あんしん", "安心", "relief, peace of mind"],
  ["ざんねん", "残念", "regrettable, too bad"],
  ["だいじょうぶ", "大丈夫", "alright, fine"],
  ["しあわせ", "幸せ", "happiness"],

  // Everyday actions
  ["そうじ", "掃除", "cleaning"],
  ["せんたく", "洗濯", "laundry"],
  ["れんしゅう", "練習", "practice"],
  ["じゅんび", "準備", "preparation"],
  ["よやく", "予約", "reservation"],
  ["あんない", "案内", "guide, information"],
  ["せつめい", "説明", "explanation"],
  ["しょうかい", "紹介", "introduction"],
  ["そうだん", "相談", "consultation"],
  ["しょうたい", "招待", "invitation"],
  ["てがみ", "手紙", "letter"],
  ["かいわ", "会話", "conversation"],
  ["れんらく", "連絡", "contact"],

  // Nature & animals
  ["どうぶつ", "動物", "animal"],
  ["しょくぶつ", "植物", "plant"],

  // Transportation & places
  ["こうつう", "交通", "traffic"],
  ["どうろ", "道路", "road"],
  ["しんごう", "信号", "traffic light"],
  ["きっぷ", "切符", "ticket"],
  ["びじゅつかん", "美術館", "art museum"],
  ["はくぶつかん", "博物館", "museum"],
  ["どうぶつえん", "動物園", "zoo"],
  ["じんじゃ", "神社", "shrine"]
];
