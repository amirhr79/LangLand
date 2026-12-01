import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';

import 'core/state/app_state.dart';
import 'core/theme/app_theme.dart';
import 'features/home/home_page.dart';

/// نقطهٔ ورود برنامه: آماده‌سازی پایگاه داده و دیکشنری آفلاین، سپس اجرای UI.
class LangLandApp extends StatefulWidget {
  const LangLandApp({super.key});

  @override
  State<LangLandApp> createState() => _LangLandAppState();
}

class _LangLandAppState extends State<LangLandApp> {
  late Future<AppState> _bootstrap;

  @override
  void initState() {
    super.initState();
    _bootstrap = AppState.create();
  }

  void _retry() {
    setState(() {
      _bootstrap = AppState.create();
    });
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<AppState>(
      future: _bootstrap,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return _wrap(const _SplashPage());
        }
        if (snapshot.hasError || !snapshot.hasData) {
          return _wrap(_ErrorPage(
            message: snapshot.error?.toString() ?? 'خطای نامشخص',
            onRetry: _retry,
          ));
        }
        return ChangeNotifierProvider<AppState>.value(
          value: snapshot.data!,
          child: _wrap(const HomePage()),
        );
      },
    );
  }

  Widget _wrap(Widget home) {
    return MaterialApp(
      title: 'زبان‌لند',
      debugShowCheckedModeBanner: false,
      locale: const Locale('fa'),
      supportedLocales: const [Locale('fa')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: buildLightTheme(),
      darkTheme: buildDarkTheme(),
      themeMode: ThemeMode.system,
      home: home,
    );
  }
}

class _SplashPage extends StatelessWidget {
  const _SplashPage();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.primaryDeep,
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(28),
              child: Image.asset('assets/icon.png', width: 120, height: 120),
            ),
            const SizedBox(height: 24),
            const Text(
              'زبان‌لند',
              style: TextStyle(
                color: Colors.white,
                fontSize: 28,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'یادگیری زبان با کتاب‌خوانی',
              style: TextStyle(color: Colors.white70, fontSize: 14),
            ),
            const SizedBox(height: 36),
            const SizedBox(
              width: 28,
              height: 28,
              child: CircularProgressIndicator(
                color: Colors.white,
                strokeWidth: 2.5,
              ),
            ),
            const SizedBox(height: 16),
            const Text(
              'در حال آماده‌سازی دیکشنری آفلاین…',
              style: TextStyle(color: Colors.white60, fontSize: 13),
            ),
          ],
        ),
      ),
    );
  }
}

class _ErrorPage extends StatelessWidget {
  const _ErrorPage({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.error_outline, size: 64, color: AppColors.red),
              const SizedBox(height: 16),
              const Text(
                'برنامه راه‌اندازی نشد',
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 12),
              Text(
                message,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 13, color: Colors.grey),
              ),
              const SizedBox(height: 24),
              FilledButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh),
                label: const Text('تلاش دوباره'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
