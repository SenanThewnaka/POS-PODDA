import 'package:flutter/material.dart';

enum NeumorphicElevation {
  flat,      // Level 0
  subtle,    // Level 1: depth ~2
  standard,  // Level 2: depth ~4
  pronounced,// Level 3: depth ~6
  concave,   // Inset / pressed / sunken
}

/// Reusable Neumorphic container providing tactile dual-shadow elevation
/// for both Light (Soft Clay) and Dark (Deep Slate) themes.
class NeumorphicCard extends StatefulWidget {
  final Widget child;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final double borderRadius;
  final NeumorphicElevation elevation;
  final Color? color;
  final VoidCallback? onTap;
  final Border? border;
  final double? width;
  final double? height;
  final ShapeBorder? customShape;

  const NeumorphicCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.margin,
    this.borderRadius = 16,
    this.elevation = NeumorphicElevation.standard,
    this.color,
    this.onTap,
    this.border,
    this.width,
    this.height,
    this.customShape,
  });

  @override
  State<NeumorphicCard> createState() => _NeumorphicCardState();
}

class _NeumorphicCardState extends State<NeumorphicCard> {
  bool _isPressed = false;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isConcave = widget.elevation == NeumorphicElevation.concave || _isPressed;

    // Crisp LMT-GO Inspired Elevated Surface
    final Color surfaceColor = widget.color ??
        (isDark
            ? (isConcave ? const Color(0xFF141416) : const Color(0xFF1C1C1E))
            : (isConcave ? const Color(0xFFF3F4F6) : const Color(0xFFFFFFFF)));

    // Single soft drop shadow
    List<BoxShadow> shadows = [];
    if (widget.elevation != NeumorphicElevation.flat && !isConcave) {
      shadows = [
        BoxShadow(
          color: isDark
              ? Colors.black.withValues(alpha: 0.25)
              : const Color(0xFF0F172A).withValues(alpha: 0.05),
          offset: const Offset(0, 4),
          blurRadius: 12,
        ),
      ];
    }

    final cardContent = Container(
      width: widget.width,
      height: widget.height,
      margin: widget.margin,
      padding: widget.padding,
      decoration: BoxDecoration(
        color: surfaceColor,
        borderRadius: BorderRadius.circular(widget.borderRadius),
        border: widget.border ??
            Border.all(
              color: isDark
                  ? Colors.white.withValues(alpha: 0.08)
                  : const Color(0xFFE5E7EB),
              width: 1,
            ),
        boxShadow: shadows,
      ),
      child: widget.child,
    );

    if (widget.onTap == null) {
      return cardContent;
    }

    return GestureDetector(
      onTapDown: (_) => setState(() => _isPressed = true),
      onTapUp: (_) => setState(() => _isPressed = false),
      onTapCancel: () => setState(() => _isPressed = false),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: _isPressed ? 0.98 : 1.0,
        duration: const Duration(milliseconds: 100),
        child: cardContent,
      ),
    );
  }
}

/// Tactile Neumorphic Button with realistic sink-in press state
class NeumorphicButton extends StatefulWidget {
  final Widget child;
  final VoidCallback? onPressed;
  final Color? color;
  final EdgeInsetsGeometry padding;
  final double borderRadius;
  final bool isSelected;
  final double? width;
  final double? height;

  const NeumorphicButton({
    super.key,
    required this.child,
    this.onPressed,
    this.color,
    this.padding = const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
    this.borderRadius = 12,
    this.isSelected = false,
    this.width,
    this.height,
  });

  @override
  State<NeumorphicButton> createState() => _NeumorphicButtonState();
}

class _NeumorphicButtonState extends State<NeumorphicButton> {
  bool _isPressed = false;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final active = widget.isSelected || _isPressed;

    final baseColor = widget.color ??
        (isDark ? const Color(0xFF1C1C1E) : const Color(0xFFFFFFFF));

    return GestureDetector(
      onTapDown: widget.onPressed == null ? null : (_) => setState(() => _isPressed = true),
      onTapUp: widget.onPressed == null ? null : (_) => setState(() => _isPressed = false),
      onTapCancel: widget.onPressed == null ? null : () => setState(() => _isPressed = false),
      onTap: widget.onPressed,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 120),
        width: widget.width,
        height: widget.height,
        padding: widget.padding,
        decoration: BoxDecoration(
          color: baseColor,
          borderRadius: BorderRadius.circular(widget.borderRadius),
          border: Border.all(
            color: active
                ? const Color(0xFF6366F1).withValues(alpha: 0.6)
                : (isDark ? Colors.white.withValues(alpha: 0.08) : const Color(0xFFE5E7EB)),
            width: active ? 1.5 : 1,
          ),
          boxShadow: [
            BoxShadow(
              color: isDark
                  ? Colors.black.withValues(alpha: active ? 0.15 : 0.25)
                  : const Color(0xFF0F172A).withValues(alpha: active ? 0.02 : 0.05),
              offset: const Offset(0, 3),
              blurRadius: 8,
            ),
          ],
        ),
        child: widget.child,
      ),
    );
  }
}
