import 'package:flutter/material.dart';

class GlassCard extends StatefulWidget {
  final Widget child;
  final EdgeInsetsGeometry? margin;
  final EdgeInsetsGeometry? padding;
  final double? width;
  final double? height;
  final VoidCallback? onLongPress;
  final VoidCallback? onTap;
  final VoidCallback? onDoubleTap;
  final Color? color;
  final double borderRadius;
  final BoxBorder? border;
  final bool accentTopBorder;

  const GlassCard({
    super.key,
    required this.child,
    this.margin,
    this.padding,
    this.width,
    this.height,
    this.onTap,
    this.onDoubleTap,
    this.onLongPress,
    this.borderRadius = 20.0,
    this.border,
    this.color,
    this.accentTopBorder = false,
  });

  @override
  State<GlassCard> createState() => _GlassCardState();
}

class _GlassCardState extends State<GlassCard> {
  bool _isPressed = false;
  bool _isHovered = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final isInteractive =
        widget.onTap != null || widget.onLongPress != null || widget.onDoubleTap != null;

    final defaultBaseColor = isDark ? const Color(0xFF162635) : const Color(0xFFFFFFFF);
    final cardColor = widget.color ?? defaultBaseColor;

    final defaultBorder = isDark
        ? Border.all(
            color: const Color(0xFF96C6DE).withValues(alpha: _isHovered ? 0.28 : 0.14),
            width: 1.0,
          )
        : Border.all(
            color: const Color(0xFF2C6B8A).withValues(alpha: _isHovered ? 0.30 : 0.14),
            width: 1.0,
          );

    final List<BoxShadow> shadows = isDark
        ? [
            BoxShadow(
              color: Colors.black.withValues(alpha: _isPressed ? 0.20 : 0.36),
              blurRadius: _isPressed ? 6 : (_isHovered ? 28 : 22),
              offset: Offset(0, _isPressed ? 3 : 10),
            ),
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.20),
              blurRadius: 6,
              offset: const Offset(0, 2),
            ),
          ]
        : [
            BoxShadow(
              color: const Color(0xFF0F1B24).withValues(alpha: _isPressed ? 0.04 : 0.09),
              blurRadius: _isPressed ? 6 : (_isHovered ? 28 : 22),
              offset: Offset(0, _isPressed ? 3 : 10),
            ),
            BoxShadow(
              color: const Color(0xFF2C6B8A).withValues(alpha: 0.06),
              blurRadius: 6,
              offset: const Offset(0, 2),
            ),
          ];

    final innerContent = Padding(
      padding: widget.padding ?? const EdgeInsets.all(16.0),
      child: Material(
        type: MaterialType.transparency,
        borderRadius: BorderRadius.circular(widget.borderRadius),
        child: widget.child,
      ),
    );

    Widget cardBody = AnimatedContainer(
      duration: const Duration(milliseconds: 170),
      curve: Curves.easeOutCubic,
      width: widget.width,
      height: widget.height,
      margin: widget.margin,
      transformAlignment: Alignment.center,
      transform: isInteractive && _isHovered && !_isPressed
          ? (Matrix4.identity()
            ..setEntry(3, 2, 0.001)
            ..rotateX(-0.015))
          : Matrix4.identity(),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(widget.borderRadius),
        border: widget.border ?? defaultBorder,
        boxShadow: shadows,
      ),
      child: widget.accentTopBorder
          ? ClipRRect(
              borderRadius: BorderRadius.circular(widget.borderRadius),
              child: Container(
                decoration: BoxDecoration(
                  border: Border(
                    top: BorderSide(color: theme.colorScheme.primary, width: 3.5),
                  ),
                ),
                child: innerContent,
              ),
            )
          : innerContent,
    );

    if (isInteractive) {
      cardBody = MouseRegion(
        onEnter: (_) {
          if (mounted) setState(() => _isHovered = true);
        },
        onExit: (_) {
          if (mounted) setState(() => _isHovered = false);
        },
        child: GestureDetector(
          onTapDown: (_) {
            if (mounted) setState(() => _isPressed = true);
          },
          onTapUp: (_) {
            if (mounted) setState(() => _isPressed = false);
          },
          onTapCancel: () {
            if (mounted) setState(() => _isPressed = false);
          },
          onTap: widget.onTap,
          onDoubleTap: widget.onDoubleTap,
          onLongPress: widget.onLongPress,
          child: AnimatedScale(
            scale: _isPressed ? 0.985 : (_isHovered ? 1.008 : 1.0),
            duration: const Duration(milliseconds: 140),
            curve: Curves.easeOutCubic,
            child: cardBody,
          ),
        ),
      );
    }

    return cardBody;
  }
}
