import 'package:cloud_firestore/cloud_firestore.dart';

class SupplierPaymentModel {
  final String id;
  final String grnId;
  final String grnNumber;
  final String? supplierId;
  final String? supplierName;
  final double amount;
  final String paymentMethod; // 'CASH' | 'BANK' | 'CHEQUE'
  final DateTime paidAt;
  final String? notes;
  final String? recordedById;
  final String? recordedByName;

  SupplierPaymentModel({
    required this.id,
    required this.grnId,
    required this.grnNumber,
    this.supplierId,
    this.supplierName,
    required this.amount,
    this.paymentMethod = 'CASH',
    required this.paidAt,
    this.notes,
    this.recordedById,
    this.recordedByName,
  });

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'grnId': grnId,
      'grnNumber': grnNumber,
      'supplierId': supplierId,
      'supplierName': supplierName,
      'amount': amount,
      'paymentMethod': paymentMethod,
      'paidAt': Timestamp.fromDate(paidAt),
      'notes': notes,
      'recordedById': recordedById,
      'recordedByName': recordedByName,
    };
  }

  factory SupplierPaymentModel.fromMap(Map<String, dynamic> map, {String? id}) {
    DateTime parseDate(dynamic val) {
      if (val is Timestamp) return val.toDate();
      if (val is int) return DateTime.fromMillisecondsSinceEpoch(val);
      if (val is String) return DateTime.tryParse(val) ?? DateTime.now();
      return DateTime.now();
    }

    return SupplierPaymentModel(
      id: id ?? map['id'] ?? '',
      grnId: map['grnId'] ?? '',
      grnNumber: map['grnNumber'] ?? '',
      supplierId: map['supplierId'],
      supplierName: map['supplierName'],
      amount: (map['amount'] ?? 0.0).toDouble(),
      paymentMethod: map['paymentMethod'] ?? 'CASH',
      paidAt: parseDate(map['paidAt']),
      notes: map['notes'],
      recordedById: map['recordedById'],
      recordedByName: map['recordedByName'],
    );
  }
}
