import 'package:cloud_firestore/cloud_firestore.dart';

class StockBatch {
  final String id;
  final String productId;
  final double costPrice;
  final double sellingPrice;
  final double currentStock;
  final DateTime createdAt;
  final bool isActive;
  final DateTime? expiryDate;
  final String? batchNumber;

  StockBatch({
    required this.id,
    required this.productId,
    required this.costPrice,
    required this.sellingPrice,
    required this.currentStock,
    required this.createdAt,
    this.isActive = true,
    this.expiryDate,
    this.batchNumber,
  });

  StockBatch copyWith({
    String? id,
    String? productId,
    double? costPrice,
    double? sellingPrice,
    double? currentStock,
    DateTime? createdAt,
    bool? isActive,
    DateTime? expiryDate,
    String? batchNumber,
  }) {
    return StockBatch(
      id: id ?? this.id,
      productId: productId ?? this.productId,
      costPrice: costPrice ?? this.costPrice,
      sellingPrice: sellingPrice ?? this.sellingPrice,
      currentStock: currentStock ?? this.currentStock,
      createdAt: createdAt ?? this.createdAt,
      isActive: isActive ?? this.isActive,
      expiryDate: expiryDate ?? this.expiryDate,
      batchNumber: batchNumber ?? this.batchNumber,
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'productId': productId,
      'costPrice': costPrice,
      'sellingPrice': sellingPrice,
      'currentStock': currentStock,
      'createdAt': createdAt.millisecondsSinceEpoch,
      'isActive': isActive,
      if (expiryDate != null) 'expiryDate': expiryDate!.millisecondsSinceEpoch,
      if (batchNumber != null) 'batchNumber': batchNumber,
    };
  }

  factory StockBatch.fromMap(Map<String, dynamic> map) {
    DateTime? parseOptionalDate(dynamic val) {
      if (val == null) return null;
      if (val is Timestamp) return val.toDate();
      if (val is int) return DateTime.fromMillisecondsSinceEpoch(val);
      if (val is String) return DateTime.tryParse(val);
      return null;
    }

    return StockBatch(
      id: map['id'] ?? '',
      productId: map['productId'] ?? '',
      costPrice: (map['costPrice'] ?? 0.0).toDouble(),
      sellingPrice: (map['sellingPrice'] ?? 0.0).toDouble(),
      currentStock: (map['currentStock'] ?? 0.0).toDouble(),
      createdAt: DateTime.fromMillisecondsSinceEpoch(map['createdAt'] ?? 0),
      isActive: map['isActive'] ?? true,
      expiryDate: parseOptionalDate(map['expiryDate']),
      batchNumber: map['batchNumber'],
    );
  }
}
