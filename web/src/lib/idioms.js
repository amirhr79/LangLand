// هستهٔ دستیِ اصطلاح‌های رایج انگلیسی که معنیِ عبارت از معنیِ واژه‌به‌واژه‌اش فرق می‌کند.
// فهرست تکمیلی MAGPIE در idioms-magpie.js است؛ فرهنگ اصلی آریانپور ویرایش نمی‌شود.
export const IDIOMS = Object.freeze([
  {
    term: 'a blessing in disguise',
    meaning: 'اتفاقی که اول ناخوشایند به نظر می‌رسد اما بعداً فایده‌اش روشن می‌شود؛ توفیق اجباری.',
    literal: 'برکتی در لباس مبدل',
  },
  {
    term: 'a dime a dozen',
    meaning: 'بسیار فراوان و معمولی؛ چیزی که به‌راحتی پیدا می‌شود و کمیاب یا ارزشمند نیست.',
    literal: 'دوازده عدد به قیمت یک سکهٔ ده‌سِنتی',
  },
  {
    term: 'a fish out of water',
    meaning: 'کسی که در محیط یا موقعیتی ناآشنا احساس غریبی و ناهماهنگی می‌کند.',
    literal: 'ماهی بیرون از آب',
  },
  {
    term: 'a piece of cake',
    aliases: ['piece of cake', 'easy as pie', 'as easy as pie'],
    meaning: 'کاری که انجام‌دادنش بسیار آسان است.',
    literal: 'یک تکه کیک',
  },
  {
    term: 'add fuel to the fire',
    meaning: 'با حرف یا رفتار خود، اختلاف یا وضعیت بدی را شدیدتر کردن.',
    literal: 'به آتش سوخت اضافه کردن',
  },
  {
    term: 'all ears',
    meaning: 'با دقت و علاقه گوش‌دادن؛ سراپا گوش بودن.',
    literal: 'تماماً گوش',
  },
  {
    term: 'at the drop of a hat',
    meaning: 'بی‌درنگ و بدون معطلی؛ به‌محض فراهم‌شدن فرصت.',
    literal: 'به‌محض افتادن کلاه',
  },
  {
    term: 'back to square one',
    meaning: 'به نقطهٔ شروع برگشتن و کاری را از ابتدا آغاز کردن.',
    literal: 'برگشتن به مربع شمارهٔ یک',
  },
  {
    term: 'bark up the wrong tree',
    meaning: 'سراغ شخص یا راه اشتباه رفتن؛ دربارهٔ موضوعی اشتباه قضاوت کردن.',
    literal: 'به درخت اشتباه پارس کردن',
  },
  {
    term: 'beat around the bush',
    meaning: 'از گفتن اصل مطلب طفره رفتن و غیرمستقیم حرف‌زدن.',
    literal: 'اطراف بوته را کوبیدن',
  },
  {
    term: 'bite off more than you can chew',
    meaning: 'پذیرفتن مسئولیتی بیشتر از آنچه بتوان از عهده‌اش برآمد.',
    literal: 'بیشتر از توان جویدن گاز زدن',
  },
  {
    term: 'bite the bullet',
    meaning: 'با شجاعت کاری دشوار یا ناخوشایند را پذیرفتن و انجام‌دادنش.',
    literal: 'گلوله را گاز گرفتن',
  },
  {
    term: 'break a leg',
    meaning: 'موفق باشی! آرزوی موفقیت، به‌ویژه پیش از اجرا یا مسابقه.',
    literal: 'پایت را بشکن',
    note: 'این عبارت آرزوی موفقیت است، نه درخواست آسیب‌زدن.',
  },
  {
    term: 'break the ice',
    meaning: 'سر صحبت را بازکردن یا از معذب‌بودن افراد در شروع یک دیدار کم‌کردن.',
    literal: 'یخ را شکستن',
  },
  {
    term: 'burn bridges',
    meaning: 'با رفتار خود راه بازگشت یا رابطه با دیگران را از بین بردن.',
    literal: 'پل‌ها را سوزاندن',
  },
  {
    term: 'burn the midnight oil',
    meaning: 'تا دیروقت شب کار یا مطالعه‌کردن.',
    literal: 'نیمه‌شب روغن چراغ را سوزاندن',
  },
  {
    term: 'by the book',
    meaning: 'دقیقاً مطابق قانون، مقررات یا روش رسمی عمل‌کردن.',
    literal: 'طبق کتاب',
  },
  {
    term: 'call it a day',
    meaning: 'کار را برای امروز تمام‌کردن و ادامه‌اش را به زمان دیگری گذاشتن.',
    literal: 'آن را یک روز نامیدن',
  },
  {
    term: "can't judge a book by its cover",
    aliases: ['cannot judge a book by its cover', 'you can’t judge a book by its cover', 'never judge a book by its cover'],
    meaning: 'ظاهر یک چیز یا شخص معیار مطمئنی برای قضاوت دربارهٔ باطن آن نیست.',
    literal: 'نمی‌توان کتاب را از روی جلدش قضاوت کرد',
  },
  {
    term: 'come rain or shine',
    meaning: 'در هر شرایطی و بدون توجه به اتفاقات؛ به‌هرحال.',
    literal: 'چه باران باشد چه آفتاب',
  },
  {
    term: 'cost an arm and a leg',
    meaning: 'بسیار گران‌بودن یا هزینهٔ زیادی داشتن.',
    literal: 'قیمت یک بازو و یک پا را داشتن',
  },
  {
    term: 'cut corners',
    meaning: 'برای صرفه‌جویی در وقت یا هزینه، از کیفیت کم‌کردن یا بعضی مراحل را نادیده‌گرفتن.',
    literal: 'گوشه‌ها را بریدن',
  },
  {
    term: 'cut to the chase',
    meaning: 'مقدمه را کنارگذاشتن و مستقیم سر اصل مطلب رفتن.',
    literal: 'به صحنهٔ تعقیب رفتن',
  },
  {
    term: "don't cry over spilled milk",
    aliases: ['do not cry over spilled milk'],
    meaning: 'برای اتفاقی که گذشته و دیگر نمی‌توان تغییرش داد افسوس نخوردن.',
    literal: 'برای شیرِ ریخته‌شده گریه نکن',
  },
  {
    term: 'elephant in the room',
    aliases: ['the elephant in the room'],
    meaning: 'موضوع مهم و آشکاری که همه می‌دانند وجود دارد اما از صحبت‌کردن درباره‌اش دوری می‌کنند.',
    literal: 'فیلِ داخل اتاق',
  },
  {
    term: 'every cloud has a silver lining',
    meaning: 'حتی در یک موقعیت بد هم ممکن است جنبه‌ای امیدوارکننده یا نتیجه‌ای خوب وجود داشته باشد.',
    literal: 'هر ابری لبه‌ای نقره‌ای دارد',
  },
  {
    term: 'face the music',
    meaning: 'پیامد یا نتیجهٔ کار خود را پذیرفتن و با آن روبه‌روشدن.',
    literal: 'با موسیقی روبه‌روشدن',
  },
  {
    term: 'get a taste of your own medicine',
    aliases: ['get a taste of my own medicine', 'get a taste of his own medicine', 'get a taste of her own medicine', 'get a taste of their own medicine'],
    meaning: 'همان رفتار ناخوشایندی را تجربه‌کردن که خود با دیگران داشته‌ای.',
    literal: 'مزهٔ داروی خودت را چشیدن',
  },
  {
    term: 'get cold feet',
    meaning: 'در لحظهٔ آخر ترسیدن یا دربارهٔ کاری که قرار است انجام شود دودل‌شدن.',
    literal: 'پاهای سرد پیدا کردن',
  },
  {
    term: 'get out of hand',
    meaning: 'از کنترل خارج‌شدن و دیگر قابل‌مدیریت نبودن.',
    literal: 'از دست خارج‌شدن',
  },
  {
    term: 'get something off your chest',
    aliases: ['get it off your chest', 'get this off your chest', 'get something off my chest', 'get something off his chest', 'get something off her chest'],
    meaning: 'حرف یا نگرانی‌ای را که مدت‌ها در دل مانده بیان‌کردن و سبک‌شدن.',
    literal: 'چیزی را از روی سینه‌ات برداشتن',
  },
  {
    term: 'get the hang of',
    meaning: 'قلق یا روش انجام کاری را یادگرفتن؛ کم‌کم در کاری مهارت پیدا کردن.',
    literal: 'آویزان‌بودنِ چیزی را گرفتن',
  },
  {
    term: 'give someone the cold shoulder',
    aliases: ['give somebody the cold shoulder', 'give me the cold shoulder', 'give you the cold shoulder', 'give him the cold shoulder', 'give her the cold shoulder', 'give them the cold shoulder'],
    meaning: 'عمداً با کسی سرد و بی‌اعتنا رفتارکردن.',
    literal: 'شانهٔ سردی به کسی دادن',
  },
  {
    term: 'go back to the drawing board',
    meaning: 'پس از ناموفق‌شدن یک طرح، دوباره از ابتدا برنامه‌ریزی یا طراحی‌کردن.',
    literal: 'به تختهٔ طراحی برگشتن',
  },
  {
    term: 'go cold turkey',
    meaning: 'ترک ناگهانی و کامل یک عادت یا مادهٔ اعتیادآور، بدون کم‌کردن تدریجی.',
    literal: 'مثل بوقلمون سرد شدن',
  },
  {
    term: 'go down in flames',
    meaning: 'با شکست کامل روبه‌روشدن یا به‌شکلی فاجعه‌بار پایان‌یافتن.',
    literal: 'در میان شعله‌ها پایین‌رفتن',
  },
  {
    term: 'go the extra mile',
    meaning: 'بیش از حد انتظار تلاش‌کردن تا نتیجهٔ بهتری به دست آید.',
    literal: 'یک مایل اضافه رفتن',
  },
  {
    term: 'hang in there',
    meaning: 'دوام بیاور و در شرایط دشوار تسلیم نشو.',
    literal: 'همان‌جا آویزان بمان',
  },
  {
    term: 'have a chip on your shoulder',
    aliases: ['have a chip on my shoulder', 'have a chip on his shoulder', 'have a chip on her shoulder', 'have a chip on their shoulder'],
    meaning: 'از چیزی رنجیده یا دلخوربودن و آمادهٔ بحث یا دعواشدن.',
    literal: 'تراشه‌ای روی شانه داشتن',
  },
  {
    term: 'have bigger fish to fry',
    meaning: 'کارها یا نگرانی‌های مهم‌تری برای رسیدگی داشتن.',
    literal: 'ماهی‌های بزرگ‌تری برای سرخ‌کردن داشتن',
  },
  {
    term: 'hit the books',
    meaning: 'با جدیت درس‌خواندن یا مطالعه‌کردن.',
    literal: 'به کتاب‌ها ضربه‌زدن',
    note: 'محاوره‌ای؛ معمولاً دربارهٔ شروع مطالعهٔ جدی گفته می‌شود.',
  },
  {
    term: 'hit the nail on the head',
    meaning: 'دقیقاً نکتهٔ اصلی را گفتن یا علت درست را تشخیص‌دادن.',
    literal: 'میخ را درست روی سرش کوبیدن',
  },
  {
    term: 'hit the road',
    meaning: 'راه‌افتادن یا سفر را آغازکردن.',
    literal: 'جاده را زدن',
  },
  {
    term: 'hit the sack',
    meaning: 'به رختخواب رفتن و خوابیدن.',
    literal: 'به کیسه ضربه‌زدن',
  },
  {
    term: 'in a nutshell',
    meaning: 'به‌طور خلاصه و کوتاه.',
    literal: 'درون پوست گردو',
  },
  {
    term: 'in hot water',
    meaning: 'در دردسر یا موقعیت دشواری قرارداشتن.',
    literal: 'در آب داغ',
  },
  {
    term: 'in the same boat',
    meaning: 'در شرایط مشابه، معمولاً دشوار، قرارداشتن.',
    literal: 'در یک قایق بودن',
  },
  {
    term: "it's not rocket science",
    aliases: ['it is not rocket science', 'not rocket science'],
    meaning: 'آن‌قدرها پیچیده یا دشوار نیست و می‌توان به‌راحتی فهمید یا انجامش داد.',
    literal: 'علم موشکی نیست',
  },
  {
    term: 'jump the gun',
    meaning: 'پیش از زمان مناسب شروع‌کردن یا زودتر از موعد اقدام‌کردن.',
    literal: 'پیش از شلیکِ تفنگ شروع‌کردن',
  },
  {
    term: 'keep an eye on',
    meaning: 'مراقب چیزی یا کسی بودن و آن را زیر نظر داشتن.',
    literal: 'یک چشم روی چیزی نگه‌داشتن',
  },
  {
    term: 'keep your fingers crossed',
    aliases: ['keep my fingers crossed', 'keep his fingers crossed', 'keep her fingers crossed', 'keep their fingers crossed'],
    meaning: 'امیدواربودن که اتفاق خوبی بیفتد؛ برای کسی آرزوی موفقیت‌کردن.',
    literal: 'انگشت‌ها را روی هم نگه‌داشتن',
  },
  {
    term: 'kill two birds with one stone',
    meaning: 'با یک کار یا اقدام، هم‌زمان به دو هدف رسیدن.',
    literal: 'با یک سنگ دو پرنده کشتن',
  },
  {
    term: 'know the ropes',
    meaning: 'فوت‌وفن و روش انجام کاری را خوب بلدبودن.',
    literal: 'طناب‌ها را شناختن',
  },
  {
    term: 'let the cat out of the bag',
    meaning: 'راز را، معمولاً ناخواسته، فاش‌کردن.',
    literal: 'گربه را از کیسه بیرون‌آوردن',
  },
  {
    term: 'let sleeping dogs lie',
    meaning: 'موضوع قدیمی یا حساس را دوباره پیش‌نکشیدن تا دردسر تازه‌ای درست نشود.',
    literal: 'گذاشتن سگ‌های خوابیده همان‌طور بخوابند',
  },
  {
    term: 'make ends meet',
    meaning: 'با درآمد موجود از پس هزینه‌های زندگی برآمدن؛ دخل‌وخرج را جورکردن.',
    literal: 'دو سر را به هم رساندن',
  },
  {
    term: 'miss the boat',
    meaning: 'فرصت مناسب را از دست‌دادن.',
    literal: 'قایق را از دست‌دادن',
  },
  {
    term: 'no pain no gain',
    aliases: ['no pain, no gain'],
    meaning: 'بدون تلاش و سختی معمولاً نمی‌توان به نتیجهٔ خوب رسید.',
    literal: 'بدون درد، دستاوردی نیست',
  },
  {
    term: 'not my cup of tea',
    meaning: 'مورد علاقه یا باب میل من نیست.',
    literal: 'فنجان چای من نیست',
  },
  {
    term: 'off the top of my head',
    meaning: 'بدون بررسی یا فکر قبلی؛ همان چیزی که همان لحظه به ذهن می‌رسد.',
    literal: 'از بالای سرم',
  },
  {
    term: 'on cloud nine',
    meaning: 'بسیار خوشحال و هیجان‌زده بودن.',
    literal: 'روی ابر شمارهٔ نه',
  },
  {
    term: 'on the fence',
    meaning: 'دربارهٔ انتخابی مرددبودن و هنوز طرفی را انتخاب‌نکردن.',
    literal: 'روی حصار',
  },
  {
    term: 'on the same page',
    meaning: 'دربارهٔ موضوعی درک یا توافق مشترک داشتن.',
    literal: 'در یک صفحه بودن',
  },
  {
    term: 'once in a blue moon',
    meaning: 'خیلی به‌ندرت؛ هر از گاهی و با فاصلهٔ زیاد.',
    literal: 'یک‌بار در ماه آبی',
  },
  {
    term: 'out of the blue',
    meaning: 'ناگهان و کاملاً غیرمنتظره.',
    literal: 'از آسمان آبی',
  },
  {
    term: 'over the moon',
    meaning: 'بسیار خوشحال و سرشار از شادی بودن.',
    literal: 'بالای ماه',
  },
  {
    term: 'pull someone’s leg',
    aliases: ['pull someone\'s leg', 'pull somebody\'s leg', 'pull my leg', 'pull your leg', 'pull his leg', 'pull her leg', 'pull their leg'],
    meaning: 'با کسی شوخی‌کردن یا سربه‌سرش گذاشتن؛ معمولاً برای دست‌انداختن دوستانه.',
    literal: 'پای کسی را کشیدن',
  },
  {
    term: 'put all your eggs in one basket',
    aliases: ['put all my eggs in one basket', 'put all his eggs in one basket', 'put all her eggs in one basket', 'put all their eggs in one basket'],
    meaning: 'همهٔ امید، سرمایه یا فرصت را به یک انتخاب وابسته‌کردن و ریسک را بالا بردن.',
    literal: 'همهٔ تخم‌مرغ‌ها را در یک سبد گذاشتن',
  },
  {
    term: 'put your foot in your mouth',
    aliases: ['put my foot in my mouth', 'put his foot in his mouth', 'put her foot in her mouth', 'put their foot in their mouth'],
    meaning: 'ناخواسته حرفی نامناسب، آزاردهنده یا خجالت‌آور زدن.',
    literal: 'پایت را در دهانت گذاشتن',
  },
  {
    term: 'rain cats and dogs',
    meaning: 'باران بسیار شدیدی باریدن.',
    literal: 'گربه و سگ باریدن',
  },
  {
    term: 'read between the lines',
    meaning: 'منظور پنهان یا ناگفتهٔ یک متن یا حرف را فهمیدن.',
    literal: 'میان خط‌ها خواندن',
  },
  {
    term: 'run out of steam',
    meaning: 'انرژی، انگیزه یا توان ادامه‌دادن را از دست‌دادن.',
    literal: 'بخار تمام‌کردن',
  },
  {
    term: 'rule of thumb',
    meaning: 'یک قاعدهٔ سرانگشتی یا روش تقریبی که معمولاً کار می‌کند.',
    literal: 'قاعدهٔ انگشت شست',
  },
  {
    term: 'see eye to eye',
    meaning: 'با کسی هم‌نظر یا هم‌عقیده بودن.',
    literal: 'چشم‌درچشم شدن',
  },
  {
    term: 'speak of the devil',
    meaning: 'وقتی دربارهٔ کسی حرف می‌زنیم و همان شخص ناگهان ظاهر می‌شود.',
    literal: 'از شیطان حرف بزن',
  },
  {
    term: 'spill the beans',
    meaning: 'راز یا اطلاعات پنهانی را فاش‌کردن.',
    literal: 'لوبیاها را ریختن',
  },
  {
    term: 'take a rain check',
    meaning: 'پیشنهادی را نپذیرفتن اما برای فرصتی دیگر به تعویق‌انداختن.',
    literal: 'برگهٔ باران گرفتن',
  },
  {
    term: 'take it with a grain of salt',
    meaning: 'حرف یا خبری را با کمی تردید و احتیاط پذیرفتن.',
    literal: 'آن را با یک دانه نمک گرفتن',
  },
  {
    term: 'the ball is in your court',
    meaning: 'حالا نوبت توست که تصمیم بگیری یا قدم بعدی را برداری.',
    literal: 'توپ در زمین توست',
  },
  {
    term: 'the best of both worlds',
    meaning: 'هم‌زمان از مزیت‌های دو وضعیت یا انتخاب بهره‌مندبودن.',
    literal: 'بهترینِ هر دو دنیا',
  },
  {
    term: 'the last straw',
    meaning: 'آخرین اتفاق آزاردهنده‌ای که صبر کسی را تمام می‌کند.',
    literal: 'آخرین کاه',
  },
  {
    term: 'the tip of the iceberg',
    meaning: 'بخش کوچک و پیدای مسئله‌ای بسیار بزرگ‌تر و پنهان.',
    literal: 'نوک کوه یخ',
  },
  {
    term: 'throw in the towel',
    meaning: 'تسلیم‌شدن یا از ادامهٔ تلاش دست‌کشیدن.',
    literal: 'حوله را انداختن',
  },
  {
    term: 'through thick and thin',
    meaning: 'در همهٔ شرایط، چه خوب و چه دشوار، کنار کسی ماندن.',
    literal: 'از میان ضخیم و نازک',
  },
  {
    term: 'under the weather',
    meaning: 'کمی ناخوش یا بیمار بودن.',
    literal: 'زیرِ آب‌وهوا',
  },
  {
    term: 'under your nose',
    meaning: 'درست جلوی چشم یا بسیار نزدیک، اما متوجهش نبودن.',
    literal: 'زیر بینی تو',
  },
  {
    term: 'up in the air',
    meaning: 'هنوز قطعی یا مشخص‌نشده؛ در انتظار تصمیم.',
    literal: 'در هوا بودن',
  },
  {
    term: 'when pigs fly',
    meaning: 'هرگز؛ برای گفتن اینکه چیزی عملاً غیرممکن است.',
    literal: 'وقتی خوک‌ها پرواز کنند',
  },
  {
    term: 'when it rains it pours',
    aliases: ['when it rains, it pours'],
    meaning: 'اتفاق‌های بد یا دشواری‌ها گاهی پشت سر هم پیش می‌آیند.',
    literal: 'وقتی باران می‌بارد، سیل می‌آید',
  },
  {
    term: 'your guess is as good as mine',
    meaning: 'من هم به اندازهٔ تو جواب را نمی‌دانم یا می‌توانم حدس بزنم.',
    literal: 'حدس تو به خوبی حدس من است',
  },
]);
