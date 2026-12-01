/// واژه/عبارت ذخیره‌شده در لایتنر به همراه وضعیت کارت FSRS.
class SavedWord {
  const SavedWord({
    required this.id,
    this.bookId,
    required this.term,
    required this.lookupKey,
    required this.meaning,
    this.sentence = '',
    this.cfi,
    required this.createdAt,
    this.state = 1, // 1=learning, 2=review, 3=relearning
    this.step,
    this.stability,
    this.difficulty,
    required this.due,
    this.lastReview,
    this.reps = 0,
    this.lapses = 0,
  });

  final int id;
  final int? bookId;
  final String term;
  final String lookupKey;
  final String meaning;
  final String sentence;
  final String? cfi;
  final int createdAt;

  // وضعیت کارت FSRS
  final int state;
  final int? step;
  final double? stability;
  final double? difficulty;
  final int due;
  final int? lastReview;
  final int reps;
  final int lapses;

  bool get isNew => lastReview == null;
  bool get isReview => state == 2;
  bool get isLearned => state == 2 && (stability ?? 0) >= 21;

  DateTime get dueDate => DateTime.fromMillisecondsSinceEpoch(due, isUtc: true);
  DateTime get createdDate =>
      DateTime.fromMillisecondsSinceEpoch(createdAt, isUtc: true);

  factory SavedWord.fromMap(Map<String, Object?> m) => SavedWord(
        id: m['id'] as int,
        bookId: m['book_id'] as int?,
        term: m['term'] as String? ?? '',
        lookupKey: m['lookup_key'] as String? ?? '',
        meaning: m['meaning'] as String? ?? '',
        sentence: m['sentence'] as String? ?? '',
        cfi: m['cfi'] as String?,
        createdAt: m['created_at'] as int? ?? 0,
        state: m['state'] as int? ?? 1,
        step: m['step'] as int?,
        stability: (m['stability'] as num?)?.toDouble(),
        difficulty: (m['difficulty'] as num?)?.toDouble(),
        due: m['due'] as int? ?? 0,
        lastReview: m['last_review'] as int?,
        reps: m['reps'] as int? ?? 0,
        lapses: m['lapses'] as int? ?? 0,
      );

  Map<String, Object?> toMap() => {
        'id': id,
        'book_id': bookId,
        'term': term,
        'lookup_key': lookupKey,
        'meaning': meaning,
        'sentence': sentence,
        'cfi': cfi,
        'created_at': createdAt,
        'state': state,
        'step': step,
        'stability': stability,
        'difficulty': difficulty,
        'due': due,
        'last_review': lastReview,
        'reps': reps,
        'lapses': lapses,
      };

  SavedWord copyWith({
    int? id,
    int? bookId,
    String? term,
    String? lookupKey,
    String? meaning,
    String? sentence,
    String? cfi,
    int? createdAt,
    int? state,
    int? step,
    double? stability,
    double? difficulty,
    int? due,
    int? lastReview,
    int? reps,
    int? lapses,
  }) =>
      SavedWord(
        id: id ?? this.id,
        bookId: bookId ?? this.bookId,
        term: term ?? this.term,
        lookupKey: lookupKey ?? this.lookupKey,
        meaning: meaning ?? this.meaning,
        sentence: sentence ?? this.sentence,
        cfi: cfi ?? this.cfi,
        createdAt: createdAt ?? this.createdAt,
        state: state ?? this.state,
        step: step ?? this.step,
        stability: stability ?? this.stability,
        difficulty: difficulty ?? this.difficulty,
        due: due ?? this.due,
        lastReview: lastReview ?? this.lastReview,
        reps: reps ?? this.reps,
        lapses: lapses ?? this.lapses,
      );
}
