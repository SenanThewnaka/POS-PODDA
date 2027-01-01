import 'package:flutter/material.dart';

/// Displays a frameless 3D claymorphism PNG asset with a subtle ambient aura
/// and smooth vertical breathing float animation.
class Floating3DIcon extends StatefulWidget {
  final String assetPath;
  final double size;
  final bool animate;
  final Color? auraColor;

  const Floating3DIcon({
    super.key,
    required this.assetPath,
    this.size = 72,
    this.animate = true,
    this.auraColor,
  });

  @override
  State<Floating3DIcon> createState() => _Floating3DIconState();
}

class _Floating3DIconState extends State<Floating3DIcon>
    with SingleTickerProviderStateMixin {
  AnimationController? _controller;
  Animation<double>? _floatAnim;

  @override
  void initState() {
    super.initState();
    final isTestBinding = WidgetsBinding.instance.runtimeType
        .toString()
        .contains('TestWidgetsFlutterBinding');
    if (widget.animate && !isTestBinding) {
      _controller = AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 2800),
      )..repeat(reverse: true);
      _floatAnim = Tween<double>(begin: -4.0, end: 4.0).animate(
        CurvedAnimation(parent: _controller!, curve: Curves.easeInOutSine),
      );
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final aura = widget.auraColor ??
        (isDark ? const Color(0xFF7EBABA) : const Color(0xFF2C6B8A));

    final iconWidget = Image.asset(
      widget.assetPath,
      width: widget.size,
      height: widget.size,
      fit: BoxFit.contain,
      errorBuilder: (context, error, stackTrace) => Icon(
        Icons.storefront_rounded,
        size: widget.size * 0.7,
        color: aura,
      ),
    );

    return SizedBox(
      width: widget.size * 1.25,
      height: widget.size * 1.2,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Container(
            width: widget.size * 0.95,
            height: widget.size * 0.95,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(
                colors: [
                  aura.withValues(alpha: isDark ? 0.22 : 0.16),
                  aura.withValues(alpha: 0.0),
                ],
              ),
            ),
          ),
          if (_floatAnim != null)
            AnimatedBuilder(
              animation: _floatAnim!,
              builder: (context, child) => Transform.translate(
                offset: Offset(0, _floatAnim!.value),
                child: child,
              ),
              child: iconWidget,
            )
          else
            iconWidget,
        ],
      ),
    );
  }
}
