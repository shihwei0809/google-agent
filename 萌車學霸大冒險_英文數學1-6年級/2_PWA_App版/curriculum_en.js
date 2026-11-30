// 國小 1–6 年級英文課程包 (108 單元：每年級上/下學期各 9 單元，完整保留原版小三 Unit 3)
window.EN_CURRICULUM = (() => {
  'use strict';

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function makeWordQuestion(target, wordPool, modeIdx, prefix = '') {
    const others = shuffle(wordPool.filter(w => w.en !== target.en)).slice(0, 3);
    const bare = target.en.replace(/^(a|an)\s+/i, '');
    const esc = bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cloze = target.example ? target.example.replace(new RegExp(`\\b${esc}\\b`, 'i'), '_____') : '';
    const canCloze = cloze && cloze !== target.example;

    const mode = modeIdx % (canCloze ? 3 : 2);
    if (mode === 0) {
      return {
        type: 'en_to_zh',
        targetKey: `w:${target.en.toLowerCase()}`,
        prompt: `${prefix}「${target.en}」${target.emoji ? ' ' + target.emoji : ''} 是什麼意思？`,
        speakText: target.en, speakLang: 'en-US',
        choices: shuffle([target.zh, ...others.map(o => o.zh)]),
        answer: target.zh,
        explain: `${target.en} = ${target.zh}。例句：${target.example || target.en}`
      };
    }
    if (mode === 1) {
      return {
        type: 'zh_to_en',
        targetKey: `w:${target.en.toLowerCase()}`,
        prompt: `${prefix}「${target.zh}」${target.emoji ? ' ' + target.emoji : ''} 的英文是哪一個？`,
        speakText: target.en, speakLang: 'en-US',
        choices: shuffle([target.en, ...others.map(o => o.en)]),
        answer: target.en,
        explain: `「${target.zh}」的英文是 ${target.en}。例句：${target.example || ''}`
      };
    }
    return {
      type: 'cloze',
      targetKey: `w:${target.en.toLowerCase()}`,
      prompt: `${prefix}填空：${cloze}（${target.zh}）`,
      speakText: target.example, speakLang: 'en-US',
      choices: shuffle([bare, ...others.map(o => o.en.replace(/^(a|an)\s+/i, ''))]),
      answer: bare,
      explain: `完整句子：${target.example}`
    };
  }

  function buildWordQuestions(unit, count = 10, excludePrompts = new Set()) {
    const words = unit.words || [];
    if (words.length < 2) return [];

    const deck = [];
    const seenPrompts = new Set(excludePrompts || []);
    const seenTargets = new Set();

    // 若傳入已出過的題目，反推可能已考過的單字（避免連對 3 題升難度時又抽到同單字）
    seenPrompts.forEach(p => {
      words.forEach(w => {
        if (p.includes(w.en) || p.includes(w.zh)) seenTargets.add(w.en.toLowerCase());
      });
    });

    const pushUnique = q => {
      if (!q || !q.prompt || seenPrompts.has(q.prompt)) return false;
      if (q.targetKey && seenTargets.has(q.targetKey)) return false;
      seenPrompts.add(q.prompt);
      if (q.targetKey) seenTargets.add(q.targetKey);
      deck.push(q);
      return true;
    };

    // 1. 本單元每個單字只出 1 題（隨機選英翻中/中翻英/克漏字）
    const startOffset = Math.floor(Math.random() * 3);
    shuffle(words).forEach((target, idx) => {
      const q = makeWordQuestion(target, words, idx + startOffset, '');
      q.targetKey = target.en.toLowerCase();
      pushUnique(q);
    });

    // 2. 加入本單元文法題
    shuffle(unit.grammarQuestions || []).forEach((gq, idx) => {
      pushUnique({
        type: 'grammar',
        targetKey: `g:${unit.id}:${idx}`,
        prompt: gq.prompt,
        speakText: gq.speakText || gq.prompt.replace(/___/g, gq.answer),
        speakLang: 'en-US',
        choices: shuffle(gq.choices),
        answer: gq.answer,
        explain: gq.explain
      });
    });

    // 3. 若不足 count 題，自動從「同年級其他單元」補齊不同單字與文法（標示【同級延伸】）
    if (deck.length < count) {
      const siblingUnits = shuffle(UNITS.filter(u => u.grade === unit.grade && u.id !== unit.id));
      for (const sib of siblingUnits) {
        if (deck.length >= count) break;
        const sibWords = shuffle(sib.words || []);
        for (let i = 0; i < sibWords.length && deck.length < count; i++) {
          const w = sibWords[i];
          if (seenTargets.has(w.en.toLowerCase())) continue;
          const q = makeWordQuestion(w, sibWords, i + startOffset, '【同級延伸】');
          q.targetKey = w.en.toLowerCase();
          pushUnique(q);
        }
        if (deck.length < count && Array.isArray(sib.grammarQuestions)) {
          sib.grammarQuestions.forEach((gq, idx) => {
            if (deck.length >= count) return;
            pushUnique({
              type: 'grammar',
              targetKey: `g:${sib.id}:${idx}`,
              prompt: `【同級延伸】${gq.prompt}`,
              speakText: gq.speakText || gq.prompt.replace(/___/g, gq.answer),
              speakLang: 'en-US',
              choices: shuffle(gq.choices),
              answer: gq.answer,
              explain: gq.explain
            });
          });
        }
      }
    }

    return shuffle(deck.slice(0, count));
  }

  // 精簡工廠函式：每行 "en|zh|emoji|example"
  const mk = (id, grade, semester, title, subtitle, list, tipTitle, tipDesc, gqPrompt, gqChoices, gqAns, gqExp) => ({
    id, grade, semester, subject: 'en', title, subtitle,
    words: list.map(row => {
      const [en, zh, emoji, example] = row.split('|');
      return { en, zh, phonetic: '', emoji: emoji || '📘', example: example || en };
    }),
    grammarTips: [{ title: tipTitle, desc: tipDesc }],
    grammarQuestions: gqPrompt ? [{ prompt: gqPrompt, choices: gqChoices, answer: gqAns, explain: gqExp }] : []
  });

  const UNITS = [
    // ================= 小一上 (9) =================
    mk('alphabet', 1, 1, '字母 A–G 探險', '小一上・Unit 1', ['apple|蘋果|🍎|A is for apple.','ball|球|⚽|B is for ball.','cat|貓咪|🐱|C is for cat.','dog|小狗|🐶|D is for dog.','egg|雞蛋|🥚|E is for egg.'], '大小寫配對', 'A-a, B-b, C-c, D-d, E-e。', '大寫 B 的小寫是？', ['b','d','p','q'], 'b', 'B 的小寫是 b。'),
    mk('e_g1_s1_2', 1, 1, '字母 H–N 探險', '小一上・Unit 2', ['hat|帽子|🎩|H is for hat.','ice|冰塊|🧊|I is for ice.','jam|果醬|🍓|J is for jam.','kite|風箏|🪁|K is for kite.','lion|獅子|🦁|L is for lion.'], '字母拼讀', 'H-h, I-i, J-j, K-k, L-l, M-m, N-n。', 'Lion 的開頭字母是？', ['L','I','K','N'], 'L', 'lion 以 L 開頭。'),
    mk('e_g1_s1_3', 1, 1, '字母 O–T 探險', '小一上・Unit 3', ['orange|橘子|🍊|O is for orange.','pig|小豬|🐷|P is for pig.','queen|皇后|👑|Q is for queen.','rabbit|兔子|🐰|R is for rabbit.','tiger|老虎|🐯|T is for tiger.'], '字母記憶', 'O-o, P-p, Q-q, R-r, S-s, T-t。', 'Queen 的開頭字母是？', ['Q','P','R','T'], 'Q', 'queen 以 Q 開頭。'),
    mk('g1_alpha_nz', 1, 1, '字母 U–Z 探險', '小一上・Unit 4', ['umbrella|雨傘|☂️|U is for umbrella.','van|廂型車|🚐|V is for van.','watch|手錶|⌚|W is for watch.','yo-yo|溜溜球|🪀|Y is for yo-yo.','zebra|斑馬|🦓|Z is for zebra.'], '字母結尾', 'U-u, V-v, W-w, X-x, Y-y, Z-z。', 'Zebra 的最後一個字首是？', ['Z','S','V','W'], 'Z', 'zebra 以 Z 開頭。'),
    mk('g1_greetings', 1, 1, '打招呼 Hello & Hi', '小一上・Unit 5', ['hello|哈囉|👋|Hello, Amy!','good morning|早安|🌅|Good morning!','thank you|謝謝你|🙏|Thank you!','sorry|對不起|🙇|I am sorry.','goodbye|再見|👋|Goodbye, Tim!'], '禮貌用語', '見面說 Hello，早安說 Good morning。', '早上見到老師要說？', ['Good morning','Goodbye','Sorry','Name'], 'Good morning', 'Good morning 是早安。'),
    mk('e_g1_s1_6', 1, 1, '自我介紹 My Name', '小一上・Unit 6', ['name|名字|🏷️|My name is Leo.','boy|男孩|👦|I am a boy.','girl|女孩|👧|She is a girl.','friend|朋友|🤝|You are my friend.','teacher|老師|👩‍🏫|Hello, teacher!'], '問名字', "What's your name? → My name is...", "What's your ___? — My name is Ben.", ['name','boy','girl','friend'], 'name', '問名字用 name。'),
    mk('e_g1_s1_7', 1, 1, '數字 1 到 5', '小一上・Unit 7', ['one|數字一|1️⃣|I have one pen.','two|數字二|2️⃣|Two red apples.','three|數字三|3️⃣|Three cute cats.','four|數字四|4️⃣|Four blue balls.','five|數字五|5️⃣|I am five.'], '單複數', '超過 1 個名詞字尾加 s。', '2 隻貓咪是 two ___。', ['cats','cat','a cat','dog'], 'cats', '複數加 s。'),
    mk('e_g1_s1_8', 1, 1, '數字 6 到 10', '小一上・Unit 8', ['six|數字六|6️⃣|Six yellow ducks.','seven|數字七|7️⃣|Seven green frogs.','eight|數字八|8️⃣|Eight big stars.','nine|數字九|9️⃣|Nine little birds.','ten|數字十|🔟|Ten fingers!'], '數數量', 'How many? 回答數字。', 'Ten 等於數字多少？', ['10','9','8','7'], '10', 'ten 是 10。'),
    mk('colors_numbers', 1, 1, '繽紛顏色 Colors', '小一上・Unit 9', ['red|紅色|🔴|It is red.','blue|藍色|🔵|The sky is blue.','yellow|黃色|🟡|A yellow banana.','green|綠色|🟢|A green tree.','pink|粉紅色|🩷|I like pink.'], '問顏色', 'What color is it? → It is red.', 'What color is a banana?', ['yellow','blue','green','pink'], 'yellow', '香蕉是黃色的。'),

    // ================= 小一下 (9) =================
    mk('animals', 1, 2, '可愛動物樂園', '小一下・Unit 1', ['bird|小鳥|🐦|A bird can fly.','duck|鴨子|🦆|A yellow duck.','monkey|猴子|🐵|Look at the monkey.','bear|小熊|🐻|A big brown bear.','frog|青蛙|🐸|A green frog.'], '動物單複數', 'Three ducks 複數要加 s。', 'Three ___ are swimming.', ['ducks','duck','a duck','bird'], 'ducks', '複數名詞加 s。'),
    mk('g1_classroom', 1, 2, '教室裡的物品', '小一下・Unit 2', ['book|書本|📘|Open your book.','desk|書桌|🪑|Clean your desk.','chair|椅子|🪑|Sit on the chair.','door|門|🚪|Close the door.','window|窗戶|🪟|Open the window.'], '教室指令', 'Open 打開 / Close 關上。', '「打開書本」英文是？', ['Open your book.','Close the door.','Sit down.','Stand up.'], 'Open your book.', 'Open 是打開。'),
    mk('g1_fruits', 1, 2, '香甜水果樂園', '小一下・Unit 3', ['banana|香蕉|🍌|I like bananas.','grape|葡萄|🍇|Purple grapes.','pear|梨子|🍐|A sweet pear.','lemon|檸檬|🍋|A sour lemon.','watermelon|西瓜|🍉|Big watermelon.'], '表達喜歡', 'I like apples / grapes.', '紫色的水果是？', ['grape','lemon','banana','pear'], 'grape', 'grape 是葡萄。'),
    mk('g1_toys', 1, 2, '我的玩具箱', '小一下・Unit 4', ['doll|洋娃娃|🪆|It is a doll.','robot|機器人|🤖|A cool robot.','car|玩具車|🏎️|My fast car.','kite|風箏|🪁|Fly a kite.','train|小火車|🚂|A toy train.'], '這是什麼', 'It is a robot.', '在天上飛的玩具是？', ['kite','doll','car','train'], 'kite', 'kite 是風箏。'),
    mk('e_g1_s2_5', 1, 2, '自然與天氣初探', '小一下・Unit 5', ['sun|太陽|☀️|Look at the sun.','moon|月亮|🌙|A bright moon.','star|星星|⭐|Twinkle little star.','cloud|雲朵|☁️|A white cloud.','rain|下雨|🌧️|I see rain.'], '自然景物', 'The sun is in the sky.', '晚上天空發亮的是？', ['moon','sun','cloud','rain'], 'moon', 'moon 是月亮。'),
    mk('e_g1_s2_6', 1, 2, '美味點心 Snacks', '小一下・Unit 6', ['cake|蛋糕|🍰|I like cake.','cookie|餅乾|🍪|A yummy cookie.','milk|牛奶|🥛|Drink some milk.','juice|果汁|🧃|Apple juice.','candy|糖果|🍬|Sweet candy.'], '點心時間', 'Have some cake!', '喝牛奶的動詞是？', ['Drink','Eat','Fly','Open'], 'Drink', '喝東西用 drink。'),
    mk('e_g1_s2_7', 1, 2, '教室動作指令', '小一下・Unit 7', ['stand up|起立|🧍|Stand up, please.','sit down|坐下|🪑|Sit down, please.','look|看|👀|Look at the board.','listen|聽|👂|Listen to me.','quiet|安靜|🤫|Be quiet!'], '祈使句', '動詞原形放句首代表請別人做某事。', '上課「請起立」怎麼說？', ['Stand up, please.','Sit down, please.','Be quiet!','Look!'], 'Stand up, please.', 'Stand up 是起立。'),
    mk('e_g1_s2_8', 1, 2, '形狀與大小', '小一下・Unit 8', ['big|大的|🐘|A big elephant.','small|小的|🐭|A small mouse.','circle|圓形|⭕|Draw a circle.','square|正方形|🟦|A blue square.','triangle|三角形|🔺|A red triangle.'], '形容詞', '形容詞放在名詞前面（a big dog）。', '大象很大隻：a ___ elephant。', ['big','small','circle','square'], 'big', 'big 是大的。'),
    mk('e_g1_s2_9', 1, 2, '我的好朋友', '小一下・Unit 9', ['play|玩耍|🎈|Let us play!','share|分享|🎁|Share your toys.','smile|微笑|😊|Give a smile.','help|幫忙|🤝|I can help you.','happy|開心的|😄|I am happy.'], '友善互動', 'Let\'s play together!', '「我們一起玩吧」：Let\'s ___!', ['play','smile','sorry','desk'], 'play', 'play 是玩耍。'),

    // ================= 小二上 (9) =================
    mk('short_vowels', 2, 1, '短母音 a / e 拼讀', '小二上・Unit 1', ['cat|貓|🐱|A fat cat.','hat|帽子|🎩|A red hat.','bed|床|🛏️|Go to bed.','pen|原子筆|🖊️|A blue pen.','hen|母雞|🐔|A brown hen.'], 'CVC 短母音', 'a 發 /æ/，e 發 /ɛ/。', '哪個字發短母音 /æ/？', ['hat','bed','pen','hen'], 'hat', 'hat 中的 a 發 /æ/。'),
    mk('g2_short_iou', 2, 1, '短母音 i / o / u 拼讀', '小二上・Unit 2', ['pig|小豬|🐷|A big pig.','fish|魚|🐟|A little fish.','box|盒子|📦|Open the box.','sun|太陽|☀️|The sun is hot.','cup|杯子|🥤|A cup of milk.'], '短母音比較', 'i /ɪ/, o /ɑ/, u /ʌ/。', '哪個字發短母音 /ʌ/？', ['sun','pig','box','fish'], 'sun', 'u 在 sun 發 /ʌ/。'),
    mk('family_body', 2, 1, '我的家人 Family', '小二上・Unit 3', ['father|爸爸|👨|He is my father.','mother|媽媽|👩|She is my mother.','brother|兄弟|👦|He is my brother.','sister|姐妹|👧|She is my sister.','grandma|奶奶/外婆|👵|I love grandma.'], 'He vs. She', '男生用 He，女生用 She。', '___ is my mother.', ['She','He','It','You'], 'She', '媽媽用 She。'),
    mk('g2_body', 2, 1, '我的五官與身體', '小二上・Unit 4', ['eyes|眼睛|👀|I have two eyes.','ears|耳朵|👂|Touch your ears.','nose|鼻子|👃|One small nose.','mouth|嘴巴|👄|Open your mouth.','hands|雙手|🙌|Clap your hands.'], '身體部位', 'Clap your hands / Touch your nose.', 'Clap your ___!（拍拍手）', ['hands','nose','mouth','ears'], 'hands', '拍手是 Clap your hands!'),
    mk('g2_num_20', 2, 1, '數字 11–20 與年齡', '小二上・Unit 5', ['eleven|十一|1️⃣1️⃣|Eleven stars.','twelve|十二|1️⃣2️⃣|Twelve months.','fifteen|十五|1️⃣5️⃣|Fifteen apples.','eighteen|十八|1️⃣8️⃣|Eighteen cars.','twenty|二十|2️⃣0️⃣|Twenty students.'], '問年齡', 'How old are you? → I am eight.', 'How ___ are you? — I am eight.', ['old','many','color','time'], 'old', '問幾歲用 How old。'),
    mk('g2_this_that', 2, 1, '近指 This 與遠指 That', '小二上・Unit 6', ['this|這個（近）|👇|This is my dog.','that|那個（遠）|👉|That is a bird.','tall|高的|🦒|He is tall.','short|矮的/短的|🐁|It is short.','cute|可愛的|🥰|This cat is cute.'], '遠近分辨', '近用 This，遠用 That。', '指遠處的鳥：___ is a bird.', ['That','This','Am','Are'], 'That', '遠處單數用 That。'),
    mk('g2_feelings', 2, 1, '情緒與感覺 Feelings', '小二上・Unit 7', ['happy|開心的|😄|I am happy!','sad|難過的|😢|Do not be sad.','angry|生氣的|😠|He is angry.','hungry|肚子餓的|😋|I am hungry.','tired|累的|😫|She is tired.'], '表達感覺', 'Are you happy? → Yes, I am.', '肚子餓要說：I am ___.', ['hungry','happy','tall','blue'], 'hungry', 'hungry 是肚子餓。'),
    mk('g2_actions', 2, 1, '活力動作動詞', '小二上・Unit 8', ['run|跑|🏃|I can run fast.','jump|跳|🦘|Jump high!','swim|游泳|🏊|Fish can swim.','sing|唱歌|🎤|Sing a song.','dance|跳舞|💃|Let us dance.'], 'I can...', 'I can + 原形動詞。', 'A rabbit can ___ high.', ['jump','swim','fly','sing'], 'jump', '兔子會跳躍 jump。'),
    mk('e_g2_s1_9', 2, 1, '可愛農場動物', '小二上・Unit 9', ['cow|乳牛|🐄|A black and white cow.','sheep|綿羊|🐑|A fluffy sheep.','horse|馬|🐴|The horse runs fast.','chicken|雞|🐔|A little chicken.','goat|山羊|🐐|A white goat.'], '農場見聞', 'What do you see? → I see a cow.', '產出牛奶的動物是？', ['cow','duck','frog','fish'], 'cow', 'cow 是乳牛。'),

    // ================= 小二下 (9) =================
    mk('e_g2_s2_1', 2, 2, '認識誰是 Who is he/she?', '小二下・Unit 1', ['who|誰|❓|Who is he?','student|學生|🎒|I am a student.','doctor|醫生|👨‍⚕️|He is a doctor.','nurse|護理師|👩‍⚕️|She is a nurse.','cook|廚師|👨‍🍳|My dad is a cook.'], 'Who 問句', 'Who is he? → He is my brother.', '___ is she? — She is my teacher.', ['Who','What','How','Where'], 'Who', '問人用 Who。'),
    mk('e_g2_s2_2', 2, 2, '我有 I have / You have', '小二下・Unit 2', ['have|有|🤲|I have a pen.','long|長的|📏|Long hair.','tail|尾巴|🦊|A long tail.','leg|腿|🦵|Four legs.','wing|翅膀|🪽|Two wings.'], '描述動物', 'A bird has two wings.', 'I ___ two big eyes.', ['have','is','am','are'], 'have', 'I 搭配 have。'),
    mk('e_g2_s2_3', 2, 2, '動物園之旅 At the Zoo', '小二下・Unit 3', ['tiger|老虎|🐯|A strong tiger.','bear|熊|🐻|A brown bear.','panda|熊貓|🐼|A cute panda.','hippo|河馬|🦛|A fat hippo.','giraffe|長頸鹿|🦒|A tall giraffe.'], '動物特徵', 'The giraffe is tall.', '脖子最長的動物是？', ['giraffe','hippo','panda','bear'], 'giraffe', 'giraffe 是長頸鹿。'),
    mk('e_g2_s2_4', 2, 2, '昆蟲與小生物', '小二下・Unit 4', ['bee|蜜蜂|🐝|A busy bee.','ant|螞蟻|🐜|A tiny ant.','butterfly|蝴蝶|🦋|A pretty butterfly.','spider|蜘蛛|🕷️|Eight legs!','ladybug|瓢蟲|🐞|A red ladybug.'], '昆蟲世界', 'Bees can fly.', '會採花蜜的昆蟲是？', ['bee','ant','spider','frog'], 'bee', 'bee 是蜜蜂。'),
    mk('e_g2_s2_5', 2, 2, '餐點與餐具', '小二下・Unit 5', ['fork|叉子|🍴|Use a fork.','spoon|湯匙|🥄|A silver spoon.','bowl|碗|🥣|A bowl of soup.','plate|盤子|🍽️|Put it on the plate.','chopsticks|筷子|🥢|Use chopsticks.'], '餐桌英語', 'Pass me the spoon, please.', '喝湯常用哪一個餐具？', ['spoon','fork','knife','plate'], 'spoon', 'spoon 是湯匙。'),
    mk('e_g2_s2_6', 2, 2, '公園遊樂場', '小二下・Unit 6', ['swing|鞦韆|🎠|Play on the swing.','slide|溜滑梯|🛝|Go down the slide.','seesaw|翹翹板|⚖️|Play on the seesaw.','tree|大樹|🌳|Under the tree.','flower|花朵|🌸|Pretty flowers.'], '在公園', 'Let\'s play on the slide!', '公園裡開滿了漂亮的花：', ['flower','slide','swing','seesaw'], 'flower', 'flower 是花朵。'),
    mk('e_g2_s2_7', 2, 2, '反義詞大配對', '小二下・Unit 7', ['hot|熱的|🔥|Hot tea.','cold|冷的|❄️|Cold water.','fast|快的|⚡|A fast car.','slow|慢的|🐢|A slow turtle.','new|新的|✨|A new book.'], '反義詞', 'hot ↔ cold, fast ↔ slow, new ↔ old。', 'fast（快）的反義詞是？', ['slow','hot','big','tall'], 'slow', 'slow 是慢的。'),
    mk('e_g2_s2_8', 2, 2, '居家與睡前時光', '小二下・Unit 8', ['lamp|檯燈|💡|Turn on the lamp.','clock|時鐘|⏰|Look at the clock.','pillow|枕頭|🛏️|A soft pillow.','blanket|棉被|🛌|A warm blanket.','good night|晚安|🌙|Good night, Mom!'], '睡前問候', '睡前說 Good night!', '睡覺時跟爸爸媽媽說？', ['Good night','Good morning','Hello','Sorry'], 'Good night', 'Good night 是晚安。'),
    mk('e_g2_s2_9', 2, 2, '子音混合音 bl / cl / pl', '小二下・Unit 9', ['blue|藍色 (bl)|🔵|A blue cap.','black|黑色 (bl)|⚫|A black cat.','clap|拍手 (cl)|👏|Clap your hands.','clock|時鐘 (cl)|⏰|A big clock.','plane|飛機 (pl)|✈️|A toy plane.'], '子音群拼讀', 'bl, cl, pl 連在一起快速滑音唸出來！', '哪個字開頭是 pl？', ['plane','blue','clap','clock'], 'plane', 'plane 以 pl 開頭。'),

    // ================= 小三上 (9，完整保留 Unit 3) =================
    mk('e_g3_s1_1', 3, 1, 'Unit 1 · 問候與學校生活', '小三上・Unit 1', ['school|學校|🏫|Go to school.','classmate|同學|🧑‍🤝‍🧑|My good classmate.','morning|早上|🌅|Good morning!','afternoon|下午|🌤️|Good afternoon!','fine|很好的|👍|I am fine, thank you.'], 'How are you?', 'I am fine, thank you. And you?', 'How are you? — I am ___, thank you.', ['fine','pen','book','school'], 'fine', '回答我很好用 fine。'),
    mk('e_g3_s1_2', 3, 1, 'Unit 2 · 幾歲與生日派對', '小三上・Unit 2', ['birthday|生日|🎂|Happy birthday!','gift|禮物|🎁|A birthday gift.','candle|蠟燭|🕯️|Nine candles.','card|卡片|💌|Make a card.','party|派對|🎉|Birthday party!'], '祝賀生日', 'Happy birthday to you!', '吹蠟燭的英文單字是？', ['candle','card','gift','party'], 'candle', 'candle 是蠟燭。'),
    mk('unit3_stationery', 3, 1, "Unit 3 · What's This?（文具與 a/an）", '小三上・原版經典單元完整收錄', ['a pencil|一枝鉛筆|✏️|It\'s a pencil.','a pen|一枝原子筆|🖊️|It\'s a pen.','a book|一本書|📘|It\'s a book.','a ruler|一把尺|📏|It\'s a ruler.','an eraser|一個橡皮擦|🧼|It\'s an eraser.','a marker|一枝麥克筆|🖍️|It\'s a marker.'], 'a vs. an 黃金口訣', '母音開頭（a,e,i,o,u）用 an；子音開頭用 a。', "What's this? — It's ___ eraser.", ['an','a','is','the'], 'an', 'eraser 以母音 e 開頭，要用 an！'),
    mk('g3_phonics_pt', 3, 1, '自然發音 Pp–Tt 大集合', '小三上・Phonics Pp–Tt', ['pig|小豬 (Pp /p/)|🐷|P is for pig.','queen|皇后 (Qq /kw/)|👑|Q is for queen.','rabbit|兔子 (Rr /r/)|🐰|R is for rabbit.','sun|太陽 (Ss /s/)|☀️|S is for sun.','tiger|老虎 (Tt /t/)|🐯|T is for tiger.'], 'Pp–Tt 發音', 'Pp /p/, Qq /kw/, Rr /r/, Ss /s/, Tt /t/。', '哪一個字開頭是 Qq /kw/？', ['queen','pig','tiger','rabbit'], 'queen', 'Qq 發 /kw/，代表字 queen。'),
    mk('e_g3_s1_5', 3, 1, 'Unit 4 · 顏色與最愛 Color', '小三上・Unit 4', ['purple|紫色|🟣|I like purple.','orange|橘色|🟠|An orange ball.','white|白色|⚪|A white rabbit.','brown|棕色|🟤|A brown bear.','gray|灰色|🐘|A gray elephant.'], '詢問顏色', 'What color do you like? → I like purple.', '大象通常是什麼顏色？', ['gray','pink','yellow','orange'], 'gray', 'gray 是灰色。'),
    mk('e_g3_s1_6', 3, 1, 'Unit 5 · 家人與職業介紹', '小三上・Unit 5', ['uncle|叔叔/舅舅|👨|He is my uncle.','aunt|阿姨/姑姑|👩|She is my aunt.','cousin|堂/表兄弟姐妹|🧒|My cute cousin.','farmer|農夫|🧑‍🌾|He is a farmer.','driver|司機|🚌|A bus driver.'], '介紹親戚', 'This is my uncle. He is a driver.', '在農場種菜的人是？', ['farmer','driver','doctor','teacher'], 'farmer', 'farmer 是農夫。'),
    mk('e_g3_s1_7', 3, 1, 'Unit 6 · 教室指令與物品複數', '小三上・Unit 6', ['pencils|很多鉛筆|✏️|Two pencils.','erasers|很多橡皮擦|🧼|Three erasers.','notebooks|筆記本|📓|Four notebooks.','crayons|蠟筆|🖍️|Colorful crayons.','scissors|剪刀|✂️|A pair of scissors.'], '複數形', 'Two pencils / Three erasers 字尾加 s。', 'Three ___ on the desk.', ['erasers','eraser','a eraser','an eraser'], 'erasers', '數量大於 1 用複數 erasers。'),
    mk('e_g3_s1_8', 3, 1, '自然發音 Uu–Zz 大集合', '小三上・Phonics Uu–Zz', ['umbrella|雨傘 (Uu)|☂️|U is for umbrella.','vet|獸醫 (Vv)|🩺|V is for vet.','water|水 (Ww)|💧|W is for water.','box|盒子 (Xx)|📦|X is in box.','zoo|動物園 (Zz)|🦁|Z is for zoo.'], 'Uu–Zz 發音', 'Uu /ʌ/, Vv /v/, Ww /w/, Xx /ks/, Yy /j/, Zz /z/。', '哪個單字含有字母 X 的 /ks/ 音？', ['box','vet','zoo','water'], 'box', 'box 字尾的 x 發 /ks/。'),
    mk('e_g3_s1_9', 3, 1, '聖誕與節慶英語', '小三上・節慶單元', ['Christmas|聖誕節|🎄|Merry Christmas!','Santa|聖誕老人|🎅|Santa is coming.','snowman|雪人|⛄|Make a snowman.','bell|鈴鐺|🔔|Jingle bells!','sock|襪子|🧦|A red Christmas sock.'], '節慶祝福', 'Merry Christmas! / Happy New Year!', '聖誕節祝福語是？', ['Merry Christmas!','Good morning!','I am sorry.','Thank you.'], 'Merry Christmas!', 'Merry Christmas 是聖誕快樂。'),

    // ================= 小三下 (9) =================
    mk('food_likes', 3, 2, '美味食物 I like...', '小三下・Unit 1', ['pizza|披薩|🍕|I like pizza.','bread|麵包|🍞|She likes bread.','cake|蛋糕|🍰|Birthday cake!','noodles|麵條|🍜|Yummy noodles.','rice|米飯|🍚|I eat rice.'], 'Do you like...?', 'Yes, I do. / No, I don\'t.', 'Do you like pizza? — Yes, I ___.', ['do','am','is','like'], 'do', 'Do you 問句用 do 簡答。'),
    mk('g3_drinks', 3, 2, '飲料與點餐時間', '小三下・Unit 2', ['milk|牛奶|🥛|I want some milk.','juice|果汁|🧃|Apple juice, please.','water|水|💧|Drink more water.','tea|茶|🍵|Hot green tea.','ice cream|冰淇淋|🍦|I want ice cream.'], '禮貌點餐', 'I want some juice, please.', '口渴想喝果汁：I want some ___.', ['juice','bread','cake','rice'], 'juice', 'juice 是果汁。'),
    mk('g3_pets', 3, 2, '寵物與數量 How many', '小三下・Unit 3', ['puppy|小狗|🐶|A cute puppy.','kitten|小貓|🐱|Two kittens.','turtle|烏龜|🐢|A slow turtle.','hamster|倉鼠|🐹|A tiny hamster.','goldfish|金魚|🐠|Three goldfish.'], 'How many', 'How many + 複數名詞。', 'How ___ cats are there? — Four.', ['many','much','old','long'], 'many', '可數名詞問數量用 How many。'),
    mk('g3_rooms', 3, 2, '房間與家具 Home', '小三下・Unit 4', ['bedroom|臥室|🛏️|Sleep in the bedroom.','kitchen|廚房|🍳|Mom is in the kitchen.','living room|客廳|🛋️|Watch TV in the living room.','bathroom|浴室|🛁|Wash in the bathroom.','sofa|沙發|🛋️|Sit on the sofa.'], 'Where is...?', 'Where is Mom? → She is in the kitchen.', '媽媽正在做飯，她在哪裡？', ['kitchen','bedroom','bathroom','school'], 'kitchen', 'kitchen 是廚房。'),
    mk('g3_can', 3, 2, '能力句型 Can you...?', '小三下・Unit 5', ['fly|飛翔|🕊️|Birds can fly.','draw|畫畫|🎨|I can draw a cat.','cook|煮飯|👨‍🍳|Dad can cook.','ride a bike|騎腳踏車|🚲|I can ride a bike.','read|閱讀|📖|She can read.'], 'Can 問答', 'Can you swim? → Yes, I can.', 'Can you ride a bike? — Yes, I ___.', ['can','do','am','is'], 'can', 'Can 問句用 can 簡答。'),
    mk('g3_days', 3, 2, '星期一到星期日', '小三下・Unit 6', ['Monday|星期一|📅|Today is Monday.','Wednesday|星期三|📅|On Wednesday.','Friday|星期五|🎉|Happy Friday!','Saturday|星期六|🎡|Play on Saturday.','Sunday|星期日|☀️|Rest on Sunday.'], '星期介系詞', '星期開頭大寫，搭配 on（on Sunday）。', 'What day is today? — It is ___ Friday.', ['(不填)','in','at','to'], '(不填)', 'It is Friday. 不加介系詞。'),
    mk('e_g3_s2_7', 3, 2, '大自然與公園風景', '小三下・Unit 7', ['river|河流|🏞️|Swim in the river.','mountain|高山|⛰️|Climb a mountain.','lake|湖泊|🌊|A blue lake.','grass|草地|🌿|Green grass.','rock|石頭|🪨|Sit on a rock.'], 'There is / are', 'There is a lake in the park.', '可以爬上去的是？', ['mountain','river','lake','grass'], 'mountain', 'mountain 是高山。'),
    mk('e_g3_s2_8', 3, 2, '長母音初探 a_e / i_e', '小三下・Unit 8', ['cake|蛋糕 (a_e)|🍰|Make a cake.','lake|湖 (a_e)|🌊|Near the lake.','kite|風箏 (i_e)|🪁|Fly a kite.','bike|腳踏車 (i_e)|🚲|Ride a bike.','five|五 (i_e)|5️⃣|High five!'], 'Magic e', '字尾 e 不發音，讓前面母音唸字母音。', '哪個字的母音發長音 /eɪ/？', ['cake','kite','bike','five'], 'cake', 'a_e 發 /eɪ/。'),
    mk('e_g3_s2_9', 3, 2, '學期末總複習 Review', '小三下・Unit 9', ['hungry|餓的|😋|Are you hungry?','thirsty|口渴的|🥤|I am thirsty.','favorite|最喜歡的|⭐|My favorite food.','yummy|美味的|🍕|Pizza is yummy!','great|太棒了|👍|That is great!'], '生活對話', 'I am thirsty. I want some water.', '口渴了要說：I am ___.', ['thirsty','hungry','tired','happy'], 'thirsty', 'thirsty 是口渴的。'),

    // ================= 小四上 (9) =================
    mk('g4_long_vowels', 4, 1, '長母音 Magic e 進階', '小四上・Unit 1', ['home|家 (o_e)|🏠|Go home.','rose|玫瑰 (o_e)|🌹|A red rose.','cute|可愛 (u_e)|🐰|A cute cat.','tube|管子 (u_e)|🧪|A test tube.','bike|腳踏車 (i_e)|🚲|Ride a bike.'], 'Magic e', 'o_e 發 /oʊ/, u_e 發 /juː/。', '哪個字發長音 /aɪ/？', ['bike','home','rose','cute'], 'bike', 'i_e 發 /aɪ/。'),
    mk('weather_time', 4, 1, '天氣與季節 Weather', '小四上・Unit 2', ['sunny|晴朗的|☀️|It\'s sunny today.','rainy|下雨的|🌧️|It\'s rainy.','windy|刮風的|💨|It\'s windy.','cloudy|多雲的|☁️|It\'s cloudy.','snowy|下雪的|❄️|It\'s snowy.'], '問天氣', "How's the weather? → It's sunny.", "___ the weather today? — It's sunny.", ["How's","What's","Who's","Where's"], "How's", "問天氣用 How's。"),
    mk('g4_clock', 4, 1, '時間表達 What time is it?', '小四上・Unit 3', ["o'clock|整點|🕛|It's nine o'clock.",'seven thirty|七點半|🕢|It\'s seven thirty.','morning|早上|🌅|In the morning.','afternoon|下午|🌤️|In the afternoon.','evening|傍晚|🌆|In the evening.'], '時間介系詞', '精確時刻用 at，早中晚用 in。', "What ___ is it? — It's eight o'clock.", ['time','weather','day','color'], 'time', '問幾點用 What time。'),
    mk('g4_where', 4, 1, '位置介系詞 in / on / under', '小四上・Unit 4', ['in|在...裡面|📦|In the box.','on|在...上面|🪑|On the desk.','under|在...下面|⬇️|Under the chair.','next to|在...旁邊|↔️|Next to the door.','behind|在...後面|🙈|Behind the tree.'], 'Where is it?', 'Where is the cat? → It is under the bed.', '書包在椅子下面：___ the chair.', ['under','in','on','at'], 'under', 'under 是在下面。'),
    mk('e_g4_s1_5', 4, 1, '房子與居家場所', '小四上・Unit 5', ['dining room|餐廳|🍽️|Eat in the dining room.','yard|院子|🌳|Play in the yard.','garage|車庫|🚗|Car in the garage.','balcony|陽台|🪴|Flowers on the balcony.','study|書房|📚|Read in the study.'], '居家空間', 'We have dinner in the dining room.', '我們吃晚餐的地方是？', ['dining room','garage','bathroom','balcony'], 'dining room', 'dining room 是餐廳。'),
    mk('e_g4_s1_6', 4, 1, '數字 30–100 整十', '小四上・Unit 6', ['thirty|三十 (30)|3️⃣0️⃣|Thirty minutes.','forty|四十 (40)|4️⃣0️⃣|Forty students.','fifty|五十 (50)|5️⃣0️⃣|Fifty dollars.','sixty|六十 (60)|6️⃣0️⃣|Sixty seconds.','one hundred|一百 (100)|💯|One hundred points!'], '整十拼法', 'forty 沒有 u 喔！（40 = forty）', '數字 40 的正確英文拼法是？', ['forty','fourty','fourteen','fifty'], 'forty', '40 拼作 forty。'),
    mk('e_g4_s1_7', 4, 1, '現在進行式 I am / You are', '小四上・Unit 7', ['writing|正在寫字|✍️|I am writing.','drawing|正在畫畫|🎨|You are drawing.','jumping|正在跳|🦘|He is jumping.','walking|正在走|🚶|She is walking.','talking|正在說話|💬|They are talking.'], 'be + V-ing', '表示此刻「正在」做的動作。', 'I ___ writing a letter now.', ['am','is','are','do'], 'am', '主詞 I 配 am。'),
    mk('present_cont', 4, 1, '現在進行式 He / She / They', '小四上・Unit 8', ['reading|正在閱讀|📖|He is reading.','running|正在跑步|🏃|She is running.','sleeping|正在睡覺|😴|The cat is sleeping.','singing|正在唱歌|🎤|They are singing.','eating|正在吃東西|🍽️|We are eating.'], '進行式單複數', '單數用 is，複數與 you 用 are。', 'Look! Tom ___ running in the park.', ['is','are','am','do'], 'is', 'Tom 用 is。'),
    mk('e_g4_s1_9', 4, 1, '複合子音 ch / sh / th', '小四上・Unit 9', ['chair|椅子 (ch)|🪑|Sit on the chair.','cheese|起司 (ch)|🧀|I like cheese.','shoe|鞋子 (sh)|👟|A new shoe.','fish|魚 (sh)|🐟|A small fish.','three|三 (th)|3️⃣|Three books.'], '雙字母子音', 'ch /tʃ/, sh /ʃ/, th /θ/。', '哪個字開頭是 sh /ʃ/？', ['shoe','chair','cheese','three'], 'shoe', 'shoe 以 sh 開頭。'),

    // ================= 小四下 (9) =================
    mk('g4_transport', 4, 2, '交通工具與上學方式', '小四下・Unit 1', ['bus|公車|🚌|Go by bus.','train|火車|🚆|Take a train.','MRT|捷運|🚇|By MRT.','scooter|機車|🛵|Ride a scooter.','on foot|走路/步行|🚶|Walk on foot.'], '交通介系詞', '搭車用 by，走路用 on foot！', 'I go to school ___ foot.', ['on','by','in','at'], 'on', '固定用法 on foot。'),
    mk('g4_clothes', 4, 2, '服飾與穿搭 Clothes', '小四下・Unit 2', ['T-shirt|T恤|👕|A white T-shirt.','jacket|外套|🧥|Put on your jacket.','skirt|裙子|👗|A pink skirt.','shoes|鞋子|👟|Running shoes.','glasses|眼鏡|👓|Wear glasses.'], '成對衣物', 'shoes, pants, glasses 用複數。', '天冷要穿外套：Put on your ___.', ['jacket','skirt','shoes','T-shirt'], 'jacket', 'jacket 是外套。'),
    mk('g4_subjects', 4, 2, '學校科目 Subjects', '小四下・Unit 3', ['English|英文課|🔤|I like English.','math|數學課|🔢|Math is fun.','music|音樂課|🎵|Music class.','art|美術課|🎨|Art class.','PE|體育課|⚽|Run in PE class.'], '最愛科目', "What's your favorite subject?", 'We run and play ball in ___ class.', ['PE','music','art','math'], 'PE', 'PE 是體育課。'),
    mk('e_g4_s2_4', 4, 2, '城市場所 Places', '小四下・Unit 4', ['park|公園|🌳|Play in the park.','library|圖書館|📚|Read in the library.','supermarket|超市|🛒|Shop at the supermarket.','post office|郵局|📮|Go to the post office.','bank|銀行|🏦|At the bank.'], 'Where are you going?', 'I am going to the library.', '安靜借書看書的地方是？', ['library','park','supermarket','bank'], 'library', 'library 是圖書館。'),
    mk('e_g4_s2_5', 4, 2, '四季與月份 Seasons', '小四下・Unit 5', ['spring|春天|🌸|Warm in spring.','summer|夏天|☀️|Hot in summer.','fall|秋天|🍁|Cool in fall.','winter|冬天|❄️|Cold in winter.','season|季節|🗓️|Four seasons.'], '季節特徵', 'Spring is warm; winter is cold.', '天氣最熱的季節是？', ['summer','spring','fall','winter'], 'summer', 'summer 是夏天。'),
    mk('e_g4_s2_6', 4, 2, '球類運動 Sports', '小四下・Unit 6', ['basketball|籃球|🏀|Play basketball.','baseball|棒球|⚾|Play baseball.','soccer|足球|⚽|Play soccer.','tennis|網球|🎾|Play tennis.','badminton|羽毛球|🏸|Play badminton.'], '運動不加 the', 'play + 球類名稱，中間不加 the！', '我喜歡打籃球：I like to play ___.', ['basketball','the basketball','a basketball','piano'], 'basketball', '球類運動不加 the。'),
    mk('e_g4_s2_7', 4, 2, '才藝與樂器 Music', '小四下・Unit 7', ['piano|鋼琴|🎹|Play the piano.','guitar|吉他|🎸|Play the guitar.','violin|小提琴|🎻|Play the violin.','drum|鼓|🥁|Play the drum.','flute|長笛|🎶|Play the flute.'], '樂器要加 the', 'play the + 樂器（play the piano）！', '彈鋼琴要說：play ___ piano.', ['the','a','an','(不填)'], 'the', '樂器前面要加 the。'),
    mk('e_g4_s2_8', 4, 2, '早中晚三餐 Meals', '小四下・Unit 8', ['breakfast|早餐|🥪|Have breakfast.','lunch|午餐|🍱|Have lunch at 12:00.','dinner|晚餐|🍲|Eat dinner with family.','soup|湯|🥣|Hot soup.','salad|沙拉|🥗|Fresh salad.'], '三餐不加 a/the', 'have breakfast / lunch / dinner。', '中午 12 點吃的正餐是？', ['lunch','breakfast','dinner','soup'], 'lunch', 'lunch 是午餐。'),
    mk('e_g4_s2_9', 4, 2, '雙母音 ee / ea / oo', '小四下・Unit 9', ['tree|大樹 (ee)|🌳|A tall tree.','bee|蜜蜂 (ee)|🐝|A busy bee.','tea|茶 (ea)|🍵|Green tea.','book|書 (oo)|📘|Read a book.','moon|月亮 (oo)|🌙|Look at the moon.'], '母音組合', 'ee/ea 常發長音 /iː/；oo 可發長音 /uː/ 或短音 /ʊ/。', '哪個字的 oo 發短音 /ʊ/？', ['book','moon','tree','tea'], 'book', 'book 中的 oo 發短音 /ʊ/。'),

    // ================= 小五上 (9) =================
    mk('daily_routine', 5, 1, '日常作息與第三人稱單數', '小五上・Unit 1', ['get up|起床|⏰|I get up at 6:30.','brush teeth|刷牙|🪥|She brushes her teeth.','have breakfast|吃早餐|🥪|Have breakfast.','do homework|寫功課|✍️|He does homework.','go to bed|睡覺|🛏️|Go to bed early.'], '三單動詞變化', 'He/She/It 動詞加 s/es（go→goes, do→does）。', 'Amy ___ to school at 7:30 every day.', ['goes','go','going','to go'], 'goes', 'Amy 為三單，用 goes。'),
    mk('g5_freq', 5, 1, '頻率副詞 always–never', '小五上・Unit 2', ['always|總是 (100%)|💯|He is always happy.','usually|通常 (80%)|🔁|I usually walk.','often|時常 (60%)|☀️|We often read.','sometimes|有時 (40%)|🌤️|Sometimes I cook.','never|從不 (0%)|🚫|I never lie.'], '副詞位置', 'be 動詞之後、一般動詞之前。', '代表 0%（從來沒有）的詞是？', ['never','always','usually','often'], 'never', 'never 表示從不。'),
    mk('g5_shopping', 5, 1, '購物與價錢 How much', '小五上・Unit 3', ['how much|多少錢|💰|How much is it?','dollar|元|💵|Fifty dollars.','cheap|便宜的|🏷️|This pen is cheap.','expensive|昂貴的|💎|Too expensive!','hundred|百|💯|Two hundred dollars.'], '問價錢', 'How much is it? / How much are they?', 'How ___ are these shoes? — 500 dollars.', ['much','many','old','tall'], 'much', '問價錢用 How much。'),
    mk('g5_health', 5, 1, '生病與身體不適', '小五上・Unit 4', ['headache|頭痛|🤕|I have a headache.','fever|發燒|🤒|He has a fever.','cold|感冒|🤧|She has a cold.','toothache|牙痛|🦷|I have a toothache.','rest|休息|🛌|Take a good rest.'], 'have vs. has', 'He/She has a fever.', 'Tim ___ a fever today.', ['has','have','is','do'], 'has', 'Tim 為三單用 has。'),
    mk('g5_jobs', 5, 1, '職業與夢想 Jobs', '小五上・Unit 5', ['doctor|醫生|👨‍⚕️|I want to be a doctor.','teacher|老師|👩‍🏫|A good teacher.','pilot|飛行員|👨‍✈️|Fly like a pilot.','police officer|警察|👮|A brave officer.','scientist|科學家|🔬|A smart scientist.'], 'want to be', 'What do you want to be? → I want to be...', 'I want ___ be a pilot.', ['to','for','at','in'], 'to', 'want to + 原形動詞。'),
    mk('e_g5_s1_6', 5, 1, '月份 January–June', '小五上・Unit 6', ['January|一月|🎆|New Year in January.','February|二月|🧧|Chinese New Year.','March|三月|🌱|Spring in March.','April|四月|🌧️|Rainy April.','May|五月|💐|Mother\'s Day in May.'], '月份搭配 in', '月份字首大寫，前面用介系詞 in。', '母親節通常在哪一個月份？', ['May','January','March','February'], 'May', 'May 是五月。'),
    mk('e_g5_s1_7', 5, 1, '月份 July–December', '小五上・Unit 7', ['July|七月|🏖️|Hot July.','August|八月|☀️|Father\'s Day in August.','October|十月|🎃|Halloween in October.','November|十一月|🍁|Cool November.','December|十二月|🎄|Christmas in December.'], '月份節日', 'Christmas is in December.', '聖誕節在哪一個月份？', ['December','July','August','October'], 'December', 'December 是十二月。'),
    mk('e_g5_s1_8', 5, 1, '序數與日期 first–tenth', '小五上・Unit 8', ['first|第一 (1st)|🥇|The first day.','second|第二 (2nd)|🥈|The second floor.','third|第三 (3rd)|🥉|The third prize.','fifth|第五 (5th)|5️⃣|May fifth.','tenth|第十 (10th)|🔟|October tenth.'], '日期用序數', '1st, 2nd, 3rd, 4th, 5th...', '「第一名」的英文序數是？', ['first','one','second','third'], 'first', 'first 是第一。'),
    mk('e_g5_s1_9', 5, 1, '助動詞 Does 問句', '小五上・Unit 9', ['does|助動詞(三單)|❓|Does he like apples?','doesn\'t|沒有(三單否定)|❌|She doesn\'t like milk.','study|讀書|📖|Does he study hard?','practice|練習|🎯|Practice English.','every day|每天|📅|Read every day.'], 'Does + 原形', '用了 Does 或 doesn\'t，後面動詞要變回原形！', 'Does Amy ___ basketball?', ['play','plays','playing','played'], 'play', 'Does 後面接原形動詞 play。'),

    // ================= 小五下 (9) =================
    mk('past_regular', 5, 2, '規則過去式 (-ed)', '小五下・Unit 1', ['played|玩了|🎮|We played games.','watched|看了|📺|Watched TV last night.','visited|拜訪了|🏡|Visited grandma.','cleaned|打掃了|🧹|Cleaned his room.','studied|讀書了|📚|Studied English.'], '規則變化', '一般加 -ed，子音+y 去 y 加 ied。', 'I ___ my room yesterday.', ['cleaned','clean','cleans','cleaning'], 'cleaned', 'yesterday 用過去式 cleaned。'),
    mk('g5_weekend', 5, 2, '過去時間與 was / were', '小五下・Unit 2', ['yesterday|昨天|📅|I was home yesterday.','last night|昨晚|🌙|It rained last night.','last weekend|上週末|🎡|Last weekend.','was|是 (am/is 過去)|⏪|She was happy.','were|是 (are 過去)|⏪|They were at school.'], '過去式 be 動詞', 'I/He/She 用 was；You/We/They 用 were。', 'They ___ at the zoo last Sunday.', ['were','was','are','is'], 'were', 'They 搭配 were。'),
    mk('g5_directions', 5, 2, '問路與方向 Directions', '小五下・Unit 3', ['go straight|直走|⬆️|Go straight ahead.','turn left|左轉|⬅️|Turn left here.','turn right|右轉|➡️|Turn right at the bank.','hospital|醫院|🏥|Where is the hospital?','bookstore|書店|🏬|Next to the bookstore.'], '禮貌問路', 'How can I get to the bookstore?', '「直走」的英文是？', ['go straight','turn left','turn right','stop'], 'go straight', 'go straight 是直走。'),
    mk('e_g5_s2_4', 5, 2, '點餐與可數/不可數', '小五下・Unit 4', ['hamburger|漢堡|🍔|Two hamburgers.','sandwich|三明治|🥪|A ham sandwich.','french fries|薯條|🍟|Some french fries.','salad|沙拉|🥗|A bowl of salad.','steak|牛排|🥩|Cook a steak.'], 'a / some', '可數單數用 a/an，不可數或複數用 some。', '不可數名詞（如水、湯）前面通常用？', ['some','a','an','two'], 'some', '不可數名詞搭配 some。'),
    mk('e_g5_s2_5', 5, 2, '台灣地名與旅遊', '小五下・Unit 5', ['Taipei|台北|🏙️|Visit Taipei 101.','Taichung|台中|🌞|Live in Taichung.','Tainan|台南|🏯|Old temples in Tainan.','Kaohsiung|高雄|⚓|Harbor in Kaohsiung.','Hualien|花蓮|⛰️|Mountains in Hualien.'], '旅遊句型', 'Where did you go? → I went to Tainan.', '以古蹟與小吃聞名的南部城市是？', ['Tainan','Taipei','Hualien','Taichung'], 'Tainan', 'Tainan 是台南。'),
    mk('e_g5_s2_6', 5, 2, '戶外休閒與露營', '小五下・Unit 6', ['camping|露營|⛺|Go camping.','hiking|健行|🥾|Go hiking in mountains.','fishing|釣魚|🎣|Go fishing by the lake.','picnic|野餐|🧺|Have a picnic.','bicycle|腳踏車|🚲|Ride a bicycle.'], 'Go + V-ing', '戶外活動常用 go + V-ing（go camping, go hiking）。', '「去露營」英文是 go ___。', ['camping','camp','camps','to camp'], 'camping', 'go + V-ing。'),
    mk('e_g5_s2_7', 5, 2, '電話禮儀與日常對話', '小五下・Unit 7', ['call|打電話|📞|Call me later.','speak|說話|🗣️|May I speak to Amy?','hold on|請稍等|⏳|Hold on, please.','message|訊息|💬|Take a message.','wrong number|打錯電話|❌|Sorry, wrong number.'], '電話英語', 'May I speak to...? / Hold on, please.', '請對方在電話線上稍等：___, please.', ['Hold on','Go straight','Turn left','Wake up'], 'Hold on', 'Hold on 是請稍等。'),
    mk('e_g5_s2_8', 5, 2, '情緒原因 Why & Because', '小五下・Unit 8', ['why|為什麼|❓|Why are you happy?','because|因為|💡|Because I won!','excited|興奮的|🤩|So excited!','nervous|緊張的|😰|A little nervous.','proud|驕傲的|🏆|Proud of you!'], 'Why 問句', 'Why 問原因，回答用 Because...。', '___ are you late? — Because I missed the bus.', ['Why','Who','Where','When'], 'Why', '問原因用 Why。'),
    mk('e_g5_s2_9', 5, 2, '小五英文總複習', '小五下・Unit 9', ['helpful|樂於助人的|🤝|She is helpful.','polite|有禮貌的|🙇|Be polite.','careful|小心的|⚠️|Be careful!','healthy|健康的|🥗|Stay healthy.','wonderful|極好的|✨|A wonderful day!'], '形容詞運用', 'Be + 形容詞（Be careful! / Be polite!）。', '過馬路要「小心」：Be ___!', ['careful','nervous','expensive','hungry'], 'careful', 'Be careful 是小心。'),

    // ================= 小六上 (9) =================
    mk('past_irregular', 6, 1, '不規則過去式 Part 1', '小六上・Unit 1', ['went|去了 (go)|🚶|I went to Taipei.','ate|吃了 (eat)|🍜|He ate noodles.','saw|看見 (see)|👁️|We saw a rainbow.','had|有/吃過 (have)|🍱|They had lunch.','did|做了 (do)|✍️|I did homework.'], '必背不規則', 'go→went, eat→ate, see→saw, have→had。', 'She ___ three apples yesterday.', ['ate','eat','eats','eating'], 'ate', 'eat 的過去式是 ate。'),
    mk('g6_past_irr2', 6, 1, '不規則過去式 Part 2', '小六上・Unit 2', ['bought|買了 (buy)|🛍️|Mom bought a gift.','took|搭/拿 (take)|📷|I took photos.','made|製作 (make)|🍰|She made a cake.','gave|給了 (give)|🎁|He gave me a card.','wrote|寫了 (write)|📝|Wrote a letter.'], '不規則進階', 'take→took, buy→bought, make→made。', 'We ___ many pictures last week.', ['took','take','takes','taking'], 'took', 'take 的過去式是 took。'),
    mk('g6_did_q', 6, 1, 'Did 過去式疑問與否定', '小六上・Unit 3', ["didn't|沒有 (過去否定)|❌|I didn't go out.",'what did|做了什麼|❓|What did you do?','where did|去了哪裡|🗺️|Where did you go?','ago|...之前|⏳|Two days ago.','enjoy|享受|🎉|Did you enjoy it?'], '照妖鏡 Did', '出現 did / didn\'t，後面動詞變回原形！', 'Did you ___ to the zoo last Sunday?', ['go','went','goes','going'], 'go', 'Did 後接原形動詞 go！'),
    mk('e_g6_s1_4', 6, 1, '過去進行式 was/were V-ing', '小六上・Unit 4', ['was reading|當時正在讀|📖|I was reading at 8.','were playing|當時正在玩|🎮|They were playing.','when|當...時候|⏰|When you called.','suddenly|突然地|⚡|Suddenly it rained.','while|當...期間|⏳|While I was sleeping.'], '過去某一刻正在', 'was / were + V-ing。', 'At 8 last night, she ___ watching TV.', ['was','were','is','are'], 'was', '過去時間點配 she 用 was。'),
    mk('e_g6_s1_5', 6, 1, '形容詞比較級 (-er)', '小六上・Unit 5', ['taller|更高的|🦒|Taller than Ben.','faster|更快的|⚡|My car is faster.','bigger|更大的|🐘|Bigger than a dog.','heavier|更重的|🏋️|Heavier than paper.','older|更老/大的|👴|Older than me.'], '比較級 than', 'A is + 比較級 + than B。', 'My bike is ___ than yours.', ['faster','fast','fastest','more fast'], 'faster', '有 than 用比較級 faster。'),
    mk('g6_compare', 6, 1, '多音節比較級 (more ...)', '小六上・Unit 6', ['more interesting|更有趣的|✨|More interesting.','more expensive|更貴的|💎|More expensive.','more beautiful|更美麗的|🌸|More beautiful.','more delicious|更美味的|🍕|More delicious.','better|更好的 (good)|👍|Better than before.'], '長字加 more', '3音節以上形容詞前面加 more，good→better。', 'good 的比較級是不規則的：', ['better','gooder','more good','best'], 'better', 'good 的比較級是 better。'),
    mk('g6_superlative', 6, 1, '形容詞最高級 (the -est)', '小六上・Unit 7', ['the tallest|最高的|🏆|He is the tallest.','the fastest|最快的|🚀|The fastest car!','the biggest|最大的|🐳|The biggest animal.','the best|最好的|🥇|You are the best!','most popular|最受歡迎的|🌟|The most popular.'], '最高級必加 the', '三者以上比較用 the + -est / the most。', 'The blue whale is ___ biggest animal.', ['the','a','an','than'], 'the', '最高級前要加 the。'),
    mk('e_g6_s1_8', 6, 1, '不定代名詞與數量詞', '小六上・Unit 8', ['both|兩者都|✌️|Both of them.','all|全部都|💯|All of us.','many|許多(可數)|📚|Many books.','much|許多(不可數)|💧|Much water.','a lot of|非常多|🌟|A lot of fun.'], '可數 vs 不可數', 'many + 可數複數；much + 不可數。', '水（water）不可數，要用？', ['much','many','a','two'], 'much', '不可數名詞用 much。'),
    mk('e_g6_s1_9', 6, 1, '疑問詞總整理 Wh-Questions', '小六上・Unit 9', ['when|何時|📅|When is your birthday?','where|哪裡|🗺️|Where do you live?','whose|誰的|🎒|Whose bag is this?','which|哪一個|☝️|Which one do you like?','how long|多久/多長|⏱️|How long does it take?'], 'Wh- 疑問詞', 'whose 問「誰的」，which 問「哪一個」。', '這枝筆是誰的？___ pen is this?', ['Whose','Who','Which','Where'], 'Whose', 'Whose 詢問物品主人。'),

    // ================= 小六下 (9) =================
    mk('future_compare', 6, 2, '未來式 will 與 tomorrow', '小六下・Unit 1', ['will|將會|🔮|I will study hard.','tomorrow|明天|🌅|We will go tomorrow.','next week|下週|📆|Next week is fun.','soon|很快地|⚡|See you soon.','won\'t|將不會|🚫|It won\'t rain.'], 'will + 原形', 'will 後面一定接原形動詞。', 'They ___ visit Japan next month.', ['will','did','were','are'], 'will', 'next month 用未來式 will。'),
    mk('e_g6_s2_2', 6, 2, '未來計畫 be going to', '小六下・Unit 2', ['going to|打算/將要|✈️|I am going to travel.','plan|計畫|📝|Make a plan.','vacation|假期|🏖️|Summer vacation!','trip|旅行|🧳|A fun trip.','visit|拜訪/參觀|🏛️|Visit a museum.'], 'be going to', '表示事前已經計畫好的未來行動。', 'She is going ___ visit Taipei.', ['to','for','at','in'], 'to', 'be going to + 原形動詞。'),
    mk('g6_countries', 6, 2, '世界國家與旅遊文化', '小六下・Unit 3', ['Taiwan|台灣|🇹🇼|I am from Taiwan.','Japan|日本|🇯🇵|Visit Japan.','the USA|美國|🇺🇸|From the USA.','the UK|英國|🇬🇧|London is in the UK.','Australia|澳洲|🇦🇺|Koalas in Australia.'], '詢問國籍', 'Where are you from? → I am from Taiwan.', 'Where ___ you from? — Taiwan.', ['are','is','do','did'], 'are', 'you 搭配 are。'),
    mk('e_g6_s2_4', 6, 2, '花費時間與金錢 (take / spend)', '小六下・Unit 4', ['spend|花費(人當主詞)|⏱️|I spend an hour reading.','take|花費(It當主詞)|🚌|It takes 10 minutes.','cost|花費金錢(物當主詞)|💰|It costs 50 dollars.','hour|小時|🕐|One hour.','minute|分鐘|⏱️|Ten minutes.'], '花費三動詞', 'It takes + 時間 + to V；人 spend 時間 + V-ing。', 'It ___ 20 minutes to get there.', ['takes','spends','costs','uses'], 'takes', 'It 當主詞表花時間用 takes。'),
    mk('e_g6_s2_5', 6, 2, '感官與連綴動詞 (look/sound)', '小六下・Unit 5', ['look|看起來|👀|You look great!','sound|聽起來|🔊|That sounds fun!','smell|聞起來|👃|It smells good.','taste|嚐起來|👅|It tastes yummy.','feel|感覺起來|🤗|I feel happy.'], '連綴 + 形容詞', 'look / sound / taste + 形容詞！', 'That idea ___ great!（聽起來很棒）', ['sounds','listens','hears','looks'], 'sounds', '主意「聽起來」用 sounds。'),
    mk('e_g6_s2_6', 6, 2, '環保與愛地球 Save Earth', '小六下・Unit 6', ['recycle|回收|♻️|Recycle bottles.','reuse|重複使用|🛍️|Reuse your bag.','reduce|減少|📉|Reduce trash.','earth|地球|🌍|Save the Earth.','turn off|關掉(電源)|💡|Turn off the lights.'], '環保 3R', 'Reduce, Reuse, Recycle 愛護地球。', '離開教室記得關燈：___ the lights.', ['Turn off','Turn on','Put on','Look at'], 'Turn off', 'Turn off 是關掉。'),
    mk('e_g6_s2_7', 6, 2, '給建議 should / shouldn\'t', '小六下・Unit 7', ['should|應該|✅|You should study.','shouldn\'t|不應該|❌|Shouldn\'t eat too much.','enough|足夠的|👍|Get enough sleep.','exercise|運動|🏃|Do more exercise.','important|重要的|⭐|Health is important.'], 'should + 原形', '給建議時 should 後面加原形動詞。', 'You ___ drink more water every day.', ['should','are','have','did'], 'should', 'should 表示應該。'),
    mk('e_g6_s2_8', 6, 2, '畢業與未來夢想', '小六下・Unit 8', ['graduate|畢業|🎓|We will graduate soon.','junior high|國中|🏫|Go to junior high.','memory|回憶|📸|Sweet memories.','dream|夢想|🌠|Follow your dream.','forever|永遠|💖|Friends forever!'], '畢業祝福', 'Best wishes to you!', '小學畢業後接下來要升上？', ['junior high','kindergarten','hospital','bookstore'], 'junior high', 'junior high 是國中。'),
    mk('g6_reading', 6, 2, '畢業總複習克漏字實戰', '小六下・Unit 9', ['because|因為|💡|Happy because I won.','although|雖然|🔄|Although it rained...','together|一起|🤝|Study together.','already|已經|✅|I already finished.','everything|每件事|🌟|Everything is ready.'], '時態判斷', '看時間副詞決定過去、現在或未來式！', 'Yesterday we ___ fun, and tomorrow we ___ play again.', ['had / will','have / did','had / did','has / will'], 'had / will', 'Yesterday 用 had，tomorrow 用 will。')
  ];

  function getUnitsByGrade(grade, semester = null) {
    return UNITS.filter(item => item.grade === Number(grade) && (semester == null || item.semester === Number(semester)));
  }
  function getUnit(id) {
    return UNITS.find(item => item.id === id) || UNITS[0];
  }
  function generateQuestions(unitId, count = 10, difficulty = 'normal', excludePrompts = new Set()) {
    return buildWordQuestions(getUnit(unitId), count, excludePrompts);
  }

  return { UNITS, getUnitsByGrade, getUnit, generateQuestions };
})();
