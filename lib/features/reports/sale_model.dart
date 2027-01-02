import 'package:cloud_firestore/cloud_firestore.dart';

class SaleItem {
  final String productId;
  final String productName;
  final double unitPrice; // Price at time of sale
  final double costPrice; // Cost at time of sale (for Profit calc)
  final double quantity;
  final double subTotal;
  final String? description;
  final bool isTaxable;

  SaleItem({
    required this.productId,
    required this.productName,
    required this.unitPrice,
    this.costPrice = 0.0,
    required this.quantity,
    required this.subTotal,
    this.description,
    this.isTaxable = true,
  });

  Map<String, dynamic> toMap() {
    return {
      'productId': productId,
      'productName': productName,
      'unitPrice': unitPrice,
      'costPrice': costPrice,
      'quantity': quantity,
      'subTotal': subTotal,
      'description': description,
      'isTaxable': isTaxable,
    };
  }

  factory SaleItem.fromMap(Map<String, dynamic> map) {
    return SaleItem(
      productId: map['productId'] ?? '',
      productName: map['productName'] ?? '',
      unitPrice: (map['unitPrice'] ?? 0.0).toDouble(),
      costPrice: (map['costPrice'] ?? 0.0).toDouble(),
      quantity: (map['quantity'] ?? 0.0).toDouble(),
      subTotal: (map['subTotal'] ?? 0.0).toDouble(),
      description: map['description'],
      isTaxable: map['isTaxable'] ?? true,
    );
  }
}

class ReturnedItem {
  final String productId;
  final String productName;
  final double quantity;
  final double unitPrice;
  final double costPrice;
  final double refundAmount;

  ReturnedItem({
    required this.productId,
    required this.productName,
    required this.quantity,
    required this.unitPrice,
    this.costPrice = 0.0,
    required this.refundAmount,
  });

  Map<String, dynamic> toMap() {
    return {
      'productId': productId,
      'productName': productName,
      'quantity': quantity,
      'unitPrice': unitPrice,
      'costPrice': costPrice,
      'refundAmount': refundAmount,
    };
  }

  factory ReturnedItem.fromMap(Map<String, dynamic> map) {
    return ReturnedItem(
      productId: map['productId'] ?? '',
      productName: map['productName'] ?? '',
      quantity: (map['quantity'] ?? 0.0).toDouble(),
      unitPrice: (map['unitPrice'] ?? 0.0).toDouble(),
      costPrice: (map['costPrice'] ?? 0.0).toDouble(),
      refundAmount: (map['refundAmount'] ?? 0.0).toDouble(),
    );
  }
}

class Sale {
  final String id;
  final DateTime timestamp;
  final double totalAmount;
  final String paymentMethod; // CASH, CARD, CREDIT
  final String? customerId;
  final double amountPaid;
  final bool isFullyPaid;
  final List<SaleItem> items; // List of items sold
  final List<String> productIds; // For Querying: "Does this sale contain product X?"
  
  // Audit Trail
  final String? userId; // Who made the sale
  final String? userName;

  // Split Tender breakdown (e.g. {'CASH': 200, 'CREDIT': 100, 'CARD': 0, 'CASH_TENDERED': 500})
  final Map<String, double>? splitPayments;

  // Returns & Void Audit Trail (backwards-compatible)
  final String status; // 'COMPLETED' | 'PARTIALLY_RETURNED' | 'VOIDED'
  final double refundedAmount;
  final String? voidReason;
  final DateTime? voidedAt;
  final String? voidedBy;
  final List<ReturnedItem> returnedItems;

  Sale({
    required this.id, 
    required this.timestamp, 
    required this.totalAmount, 
    required this.paymentMethod, 
    this.customerId,
    this.amountPaid = 0.0,
    this.isFullyPaid = true, // Default true for Cash/Card, False for Credit (handled in repo)
    this.items = const [],
    List<String>? productIds,
    this.userId,
    this.userName,
    this.splitPayments,
    this.status = 'COMPLETED',
    this.refundedAmount = 0.0,
    this.voidReason,
    this.voidedAt,
    this.voidedBy,
    this.returnedItems = const [],
  }) : productIds = productIds ?? items.map((e) => e.productId).toList();

  bool get isVoided => status == 'VOIDED';
  bool get hasReturns => status == 'PARTIALLY_RETURNED' || refundedAmount > 0;
  double get netAmount => (totalAmount - refundedAmount).clamp(0.0, double.infinity);

  double returnedQuantityFor(String productId) {
    double sum = 0.0;
    for (final item in returnedItems) {
      if (item.productId == productId) {
        sum += item.quantity;
      }
    }
    return sum;
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'timestamp': Timestamp.fromDate(timestamp),
      'totalAmount': totalAmount,
      'paymentMethod': paymentMethod,
      'customerId': customerId,
      'amountPaid': amountPaid,
      'isFullyPaid': isFullyPaid,
      'items': items.map((x) => x.toMap()).toList(),
      'productIds': productIds,
      'userId': userId,
      'userName': userName,
      if (splitPayments != null) 'splitPayments': splitPayments,
      'status': status,
      'refundedAmount': refundedAmount,
      if (voidReason != null) 'voidReason': voidReason,
      if (voidedAt != null) 'voidedAt': Timestamp.fromDate(voidedAt!),
      if (voidedBy != null) 'voidedBy': voidedBy,
      if (returnedItems.isNotEmpty) 'returnedItems': returnedItems.map((x) => x.toMap()).toList(),
    };
  }

  factory Sale.fromMap(Map<String, dynamic> map) {
    DateTime parseTimestamp(dynamic val) {
      if (val is Timestamp) return val.toDate();
      if (val is String) return DateTime.tryParse(val) ?? DateTime.now();
      if (val is int) return DateTime.fromMillisecondsSinceEpoch(val);
      return DateTime.now(); // Fallback
    }

    DateTime? parseOptionalTimestamp(dynamic val) {
      if (val == null) return null;
      if (val is Timestamp) return val.toDate();
      if (val is String) return DateTime.tryParse(val);
      if (val is int) return DateTime.fromMillisecondsSinceEpoch(val);
      return null;
    }

    return Sale(
      id: map['id'] ?? '',
      timestamp: parseTimestamp(map['timestamp']),
      totalAmount: (map['totalAmount'] ?? 0.0).toDouble(),
      paymentMethod: map['paymentMethod'] ?? '',
      customerId: map['customerId'],
      amountPaid: (map['amountPaid'] ?? 0.0).toDouble(),
      isFullyPaid: map['isFullyPaid'] ?? false,
      items: List<SaleItem>.from(
        (map['items'] as List<dynamic>? ?? []).map<SaleItem>(
          (x) => SaleItem.fromMap(x as Map<String, dynamic>),
        ),
      ),
      productIds: List<String>.from(map['productIds'] ?? []),
      userId: map['userId'],
      userName: map['userName'],
      splitPayments: (map['splitPayments'] as Map<dynamic, dynamic>?)?.map(
        (k, v) => MapEntry(k.toString(), (v as num).toDouble()),
      ),
      status: map['status'] ?? 'COMPLETED',
      refundedAmount: (map['refundedAmount'] ?? 0.0).toDouble(),
      voidReason: map['voidReason'],
      voidedAt: parseOptionalTimestamp(map['voidedAt']),
      voidedBy: map['voidedBy'],
      returnedItems: List<ReturnedItem>.from(
        (map['returnedItems'] as List<dynamic>? ?? []).map<ReturnedItem>(
          (x) => ReturnedItem.fromMap(x as Map<String, dynamic>),
        ),
      ),
    );
  }

  double get cashTendered {
    if (paymentMethod == 'CASH') return amountPaid;
    if (paymentMethod == 'SPLIT' && splitPayments != null) {
      return splitPayments!['CASH_TENDERED'] ?? splitPayments!['CASH'] ?? 0.0;
    }
    return totalAmount;
  }

  double get changeDue {
    if (paymentMethod == 'CASH') {
      return (amountPaid - totalAmount).clamp(0.0, double.infinity);
    }
    if (paymentMethod == 'SPLIT' && splitPayments != null) {
      final cashPortion = splitPayments!['CASH'] ?? 0.0;
      final tendered = splitPayments!['CASH_TENDERED'] ?? cashPortion;
      return (tendered - cashPortion).clamp(0.0, double.infinity);
    }
    return 0.0;
  }

  Sale copyWith({
    String? id,
    DateTime? timestamp,
    double? totalAmount,
    String? paymentMethod,
    String? customerId,
    double? amountPaid,
    bool? isFullyPaid,
    List<SaleItem>? items,
    List<String>? productIds,
    String? userId,
    String? userName,
    Map<String, double>? splitPayments,
    String? status,
    double? refundedAmount,
    String? voidReason,
    DateTime? voidedAt,
    String? voidedBy,
    List<ReturnedItem>? returnedItems,
  }) {
    return Sale(
      id: id ?? this.id,
      timestamp: timestamp ?? this.timestamp,
      totalAmount: totalAmount ?? this.totalAmount,
      paymentMethod: paymentMethod ?? this.paymentMethod,
      customerId: customerId ?? this.customerId,
      amountPaid: amountPaid ?? this.amountPaid,
      isFullyPaid: isFullyPaid ?? this.isFullyPaid,
      items: items ?? this.items,
      productIds: productIds ?? this.productIds,
      userId: userId ?? this.userId,
      userName: userName ?? this.userName,
      splitPayments: splitPayments ?? this.splitPayments,
      status: status ?? this.status,
      refundedAmount: refundedAmount ?? this.refundedAmount,
      voidReason: voidReason ?? this.voidReason,
      voidedAt: voidedAt ?? this.voidedAt,
      voidedBy: voidedBy ?? this.voidedBy,
      returnedItems: returnedItems ?? this.returnedItems,
    );
  }
}
