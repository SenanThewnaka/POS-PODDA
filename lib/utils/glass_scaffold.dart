import 'package:flutter/material.dart';

class GlassScaffold extends StatelessWidget {
  final Widget body;
  final PreferredSizeWidget? appBar;
  final Widget? floatingActionButton;
  final Widget? bottomNavigationBar;
  final bool extendBody;
  final Widget? drawer;

  const GlassScaffold({
    super.key,
    required this.body,
    this.appBar,
    this.floatingActionButton,
    this.bottomNavigationBar,
    this.extendBody = false,
    this.drawer,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final backgroundColor = theme.scaffoldBackgroundColor;

    return Scaffold(
      extendBody: extendBody,
      extendBodyBehindAppBar: true,
      appBar: appBar,
      drawer: drawer,
      floatingActionButton: floatingActionButton,
      bottomNavigationBar: bottomNavigationBar,
      backgroundColor: backgroundColor,
      body: Stack(
        children: [
          Positioned.fill(
            child: IgnorePointer(
              child: RepaintBoundary(
                child: CustomPaint(
                  painter: _SynthoraBlueprintPainter(isDark: isDark),
                ),
              ),
            ),
          ),
          SafeArea(
            bottom: !extendBody,
            child: body,
          ),
        ],
      ),
    );
  }
}

class _SynthoraBlueprintPainter extends CustomPainter {
  final bool isDark;

  const _SynthoraBlueprintPainter({required this.isDark});

  @override
  void paint(Canvas canvas, Size size) {
    const step = 64.0;
    final linePaint = Paint()
      ..color = (isDark ? const Color(0xFF96C6DE) : const Color(0xFF2C6B8A))
          .withValues(alpha: isDark ? 0.045 : 0.04)
      ..strokeWidth = 1.0;

    for (double x = 0; x <= size.width; x += step) {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), linePaint);
    }
    for (double y = 0; y <= size.height; y += step) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y), linePaint);
    }

    final glowCenter = Offset(size.width * 0.85, size.height * 0.12);
    final glowRadius = size.shortestSide * 0.65;
    final glowPaint = Paint()
      ..shader = RadialGradient(
        colors: [
          (isDark ? const Color(0xFF7EBABA) : const Color(0xFF2C6B8A))
              .withValues(alpha: isDark ? 0.11 : 0.09),
          Colors.transparent,
        ],
      ).createShader(Rect.fromCircle(center: glowCenter, radius: glowRadius));

    canvas.drawCircle(glowCenter, glowRadius, glowPaint);
  }

  @override
  bool shouldRepaint(covariant _SynthoraBlueprintPainter oldDelegate) =>
      oldDelegate.isDark != isDark;
}
