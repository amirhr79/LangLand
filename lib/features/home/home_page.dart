import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/state/app_state.dart';
import '../../core/utils/text_utils.dart';
import '../dictionary/dictionary_page.dart';
import '../leitner/leitner_page.dart';
import '../library/library_page.dart';

/// صفحهٔ اصلی با سه بخش: کتابخانه، لایتنر و دیکشنری.
class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  int _index = 0;

  static const _pages = [
    LibraryPage(),
    LeitnerPage(),
    DictionaryPage(),
  ];

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final due = state.stats.dueCount;
    return Scaffold(
      body: IndexedStack(index: _index, children: _pages),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: [
          const NavigationDestination(
            icon: Icon(Icons.menu_book_outlined),
            selectedIcon: Icon(Icons.menu_book),
            label: 'کتابخانه',
          ),
          NavigationDestination(
            icon: due > 0
                ? Badge(
                    label: Text(faDigits(due)),
                    child: const Icon(Icons.style_outlined),
                  )
                : const Icon(Icons.style_outlined),
            selectedIcon: due > 0
                ? Badge(
                    label: Text(faDigits(due)),
                    child: const Icon(Icons.style),
                  )
                : const Icon(Icons.style),
            label: 'لایتنر',
          ),
          const NavigationDestination(
            icon: Icon(Icons.translate_outlined),
            selectedIcon: Icon(Icons.translate),
            label: 'دیکشنری',
          ),
        ],
      ),
    );
  }
}
