import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

class ThemeNotifier extends StateNotifier<ThemeMode> {
  ThemeNotifier() : super(ThemeMode.system) {
    _loadTheme();
  }

  Future<void> _loadTheme() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString('themeMode');
    if (saved == 'light') {
      state = ThemeMode.light;
    } else if (saved == 'dark') {
      state = ThemeMode.dark;
    } else {
      state = ThemeMode.system;
    }
  }

  Future<void> setTheme(ThemeMode mode) async {
    state = mode;
    final prefs = await SharedPreferences.getInstance();
    if (mode == ThemeMode.light) {
      prefs.setString('themeMode', 'light');
    } else if (mode == ThemeMode.dark) {
      prefs.setString('themeMode', 'dark');
    } else {
      prefs.setString('themeMode', 'system');
    }
  }
}

final themeModeProvider = StateNotifierProvider<ThemeNotifier, ThemeMode>((ref) {
  return ThemeNotifier();
});

class AppTheme {
  static TextTheme _buildTextTheme(TextTheme base, Color bodyColor, Color displayColor) {
    final jakarta = GoogleFonts.plusJakartaSansTextTheme(base).apply(
      bodyColor: bodyColor,
      displayColor: displayColor,
    );
    return jakarta.copyWith(
      headlineLarge: GoogleFonts.sora(textStyle: jakarta.headlineLarge, fontWeight: FontWeight.w700, color: displayColor),
      headlineMedium: GoogleFonts.sora(textStyle: jakarta.headlineMedium, fontWeight: FontWeight.w700, color: displayColor),
      headlineSmall: GoogleFonts.sora(textStyle: jakarta.headlineSmall, fontWeight: FontWeight.w700, color: displayColor),
      titleLarge: GoogleFonts.sora(textStyle: jakarta.titleLarge, fontWeight: FontWeight.w700, color: displayColor),
      titleMedium: GoogleFonts.sora(textStyle: jakarta.titleMedium, fontWeight: FontWeight.w700, color: displayColor),
    );
  }

  // --- LIGHT THEME (Synthora Slate-Cerulean) ---
  static final lightTheme = ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    colorScheme: const ColorScheme.light(
      surface: Color(0xFFFFFFFF),
      primary: Color(0xFF2C6B8A),
      onPrimary: Colors.white,
      secondary: Color(0xFF047857),
      onSecondary: Colors.white,
      tertiary: Color(0xFF286F78),
      error: Color(0xFFB91C1C),
      onSurface: Color(0xFF0F1B24),
    ),
    scaffoldBackgroundColor: const Color(0xFFF7FAFC),
    appBarTheme: AppBarTheme(
      backgroundColor: Colors.transparent,
      surfaceTintColor: Colors.transparent,
      centerTitle: true,
      elevation: 0,
      titleTextStyle: GoogleFonts.sora(
        color: const Color(0xFF0F1B24),
        fontSize: 20,
        fontWeight: FontWeight.w700,
      ),
      iconTheme: const IconThemeData(color: Color(0xFF0F1B24)),
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: const Color(0xFF0F1B24).withValues(alpha: 0.10), width: 1),
      ),
      color: const Color(0xFFFFFFFF),
      margin: const EdgeInsets.symmetric(vertical: 6, horizontal: 12),
    ),
    tabBarTheme: TabBarThemeData(
      indicator: BoxDecoration(
        color: const Color(0xFF2C6B8A),
        borderRadius: BorderRadius.circular(999),
      ),
      indicatorSize: TabBarIndicatorSize.tab,
      labelColor: Colors.white,
      unselectedLabelColor: const Color(0xFF4A6173),
      labelStyle: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
      unselectedLabelStyle: const TextStyle(fontWeight: FontWeight.w500, fontSize: 13),
      dividerColor: Colors.transparent,
    ),
    textTheme: _buildTextTheme(
      ThemeData.light().textTheme,
      const Color(0xFF334756),
      const Color(0xFF0F1B24),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: const Color(0xFFF2F7FA),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: const Color(0xFF2C6B8A).withValues(alpha: 0.18), width: 1),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: const Color(0xFF2C6B8A).withValues(alpha: 0.18), width: 1),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: Color(0xFF2C6B8A), width: 2),
      ),
      contentPadding: const EdgeInsets.symmetric(vertical: 14, horizontal: 16),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        minimumSize: const Size(64, 48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
        backgroundColor: const Color(0xFF2C6B8A),
        foregroundColor: Colors.white,
        elevation: 3,
        shadowColor: const Color(0xFF2C6B8A).withValues(alpha: 0.35),
        textStyle: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
      ),
    ),
  );

  // --- DARK THEME (Synthora Deep Slate & Seafoam) ---
  static final darkTheme = ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    colorScheme: const ColorScheme.dark(
      surface: Color(0xFF162635),
      primary: Color(0xFF7EBABA),
      onPrimary: Color(0xFF0D1720),
      secondary: Color(0xFF10B981),
      onSecondary: Color(0xFF0D1720),
      tertiary: Color(0xFF96C6DE),
      error: Color(0xFFF87171),
      onSurface: Color(0xFFEBF4F7),
    ),
    scaffoldBackgroundColor: const Color(0xFF0D1720),
    appBarTheme: AppBarTheme(
      backgroundColor: Colors.transparent,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      centerTitle: false,
      titleTextStyle: GoogleFonts.sora(
        color: const Color(0xFFEBF4F7),
        fontSize: 20,
        fontWeight: FontWeight.w700,
        letterSpacing: 0.2,
      ),
      iconTheme: const IconThemeData(color: Color(0xFFEBF4F7)),
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: const Color(0xFF96C6DE).withValues(alpha: 0.14), width: 1),
      ),
      color: const Color(0xFF162635),
      margin: const EdgeInsets.symmetric(vertical: 6, horizontal: 12),
    ),
    tabBarTheme: TabBarThemeData(
      indicator: BoxDecoration(
        color: const Color(0xFF7EBABA),
        borderRadius: BorderRadius.circular(999),
      ),
      indicatorSize: TabBarIndicatorSize.tab,
      labelColor: const Color(0xFF0D1720),
      unselectedLabelColor: const Color(0xFF8FA9BC),
      labelStyle: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
      unselectedLabelStyle: const TextStyle(fontWeight: FontWeight.w500, fontSize: 13),
      dividerColor: Colors.transparent,
    ),
    textTheme: _buildTextTheme(
      ThemeData.dark().textTheme,
      const Color(0xFFB4CAD8),
      const Color(0xFFEBF4F7),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: const Color(0xFF0F1B26),
      hintStyle: const TextStyle(color: Color(0xFF7590A3)),
      labelStyle: const TextStyle(color: Color(0xFF8FA9BC)),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: const Color(0xFF96C6DE).withValues(alpha: 0.16), width: 1),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: const Color(0xFF96C6DE).withValues(alpha: 0.16), width: 1),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: Color(0xFF7EBABA), width: 2),
      ),
      contentPadding: const EdgeInsets.symmetric(vertical: 14, horizontal: 16),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        minimumSize: const Size(64, 50),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
        backgroundColor: const Color(0xFF7EBABA),
        foregroundColor: const Color(0xFF0D1720),
        elevation: 3,
        shadowColor: Colors.black.withValues(alpha: 0.55),
        textStyle: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
      ),
    ),
    iconTheme: const IconThemeData(color: Color(0xFF8FA9BC)),
    dividerTheme: DividerThemeData(color: const Color(0xFF96C6DE).withValues(alpha: 0.12), thickness: 1),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: Color(0xFF162635),
      modalBackgroundColor: Color(0xFF162635),
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: const Color(0xFF162635),
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: const Color(0xFF96C6DE).withValues(alpha: 0.14)),
      ),
      titleTextStyle: GoogleFonts.sora(fontSize: 20, fontWeight: FontWeight.w700, color: const Color(0xFFEBF4F7)),
    ),
    textSelectionTheme: TextSelectionThemeData(
      cursorColor: const Color(0xFF7EBABA),
      selectionColor: const Color(0xFF7EBABA).withValues(alpha: 0.30),
      selectionHandleColor: const Color(0xFF7EBABA),
    ),
  );
}

/// Elevated surface decoration utilities (Synthora 3D slate-cerulean style)
class NeumorphicDecoration {
  static BoxDecoration convex({
    required bool isDark,
    double borderRadius = 18,
    Color? color,
    Border? border,
    double depth = 4.5,
  }) {
    final baseColor = color ?? (isDark ? const Color(0xFF162635) : const Color(0xFFFFFFFF));
    return BoxDecoration(
      color: baseColor,
      borderRadius: BorderRadius.circular(borderRadius),
      border: border ??
          Border.all(
            color: isDark
                ? const Color(0xFF96C6DE).withValues(alpha: 0.14)
                : const Color(0xFF2C6B8A).withValues(alpha: 0.14),
            width: 1,
          ),
      boxShadow: [
        BoxShadow(
          color: isDark
              ? Colors.black.withValues(alpha: 0.34)
              : const Color(0xFF0F1B24).withValues(alpha: 0.08),
          offset: const Offset(0, 8),
          blurRadius: 20,
        ),
        BoxShadow(
          color: isDark
              ? Colors.black.withValues(alpha: 0.18)
              : const Color(0xFF2C6B8A).withValues(alpha: 0.05),
          offset: const Offset(0, 2),
          blurRadius: 6,
        ),
      ],
    );
  }

  static BoxDecoration concave({
    required bool isDark,
    double borderRadius = 16,
    Color? color,
    Border? border,
    double depth = 3,
  }) {
    final baseColor = color ?? (isDark ? const Color(0xFF0F1B26) : const Color(0xFFEEF4F8));
    return BoxDecoration(
      color: baseColor,
      borderRadius: BorderRadius.circular(borderRadius),
      border: border ??
          Border.all(
            color: isDark
                ? const Color(0xFF96C6DE).withValues(alpha: 0.10)
                : const Color(0xFF2C6B8A).withValues(alpha: 0.12),
            width: 1,
          ),
    );
  }
}
