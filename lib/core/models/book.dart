/// مدل کتاب واردشده از حافظهٔ دستگاه.
class Book {
  const Book({
    required this.id,
    required this.title,
    required this.author,
    required this.filePath,
    this.coverPath,
    required this.addedAt,
    this.lastReadAt,
    this.lastCfi,
    this.progress = 0,
    this.locations,
  });

  final int id;
  final String title;
  final String author;
  final String filePath;
  final String? coverPath;
  final int addedAt;
  final int? lastReadAt;
  final String? lastCfi;
  final double progress;
  final String? locations;

  factory Book.fromMap(Map<String, Object?> m) => Book(
        id: m['id'] as int,
        title: m['title'] as String? ?? '',
        author: m['author'] as String? ?? '',
        filePath: m['file_path'] as String? ?? '',
        coverPath: m['cover_path'] as String?,
        addedAt: m['added_at'] as int? ?? 0,
        lastReadAt: m['last_read_at'] as int?,
        lastCfi: m['last_cfi'] as String?,
        progress: (m['progress'] as num?)?.toDouble() ?? 0,
        locations: m['locations'] as String?,
      );

  Map<String, Object?> toMap() => {
        'id': id,
        'title': title,
        'author': author,
        'file_path': filePath,
        'cover_path': coverPath,
        'added_at': addedAt,
        'last_read_at': lastReadAt,
        'last_cfi': lastCfi,
        'progress': progress,
        'locations': locations,
      };

  Book copyWith({
    int? id,
    String? title,
    String? author,
    String? filePath,
    String? coverPath,
    int? addedAt,
    int? lastReadAt,
    String? lastCfi,
    double? progress,
    String? locations,
  }) =>
      Book(
        id: id ?? this.id,
        title: title ?? this.title,
        author: author ?? this.author,
        filePath: filePath ?? this.filePath,
        coverPath: coverPath ?? this.coverPath,
        addedAt: addedAt ?? this.addedAt,
        lastReadAt: lastReadAt ?? this.lastReadAt,
        lastCfi: lastCfi ?? this.lastCfi,
        progress: progress ?? this.progress,
        locations: locations ?? this.locations,
      );
}
