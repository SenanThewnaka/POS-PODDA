import 'package:cloud_firestore/cloud_firestore.dart';

class ExpenseCategories {
  static const List<String> all = [
    'Rent',
    'Utilities',
    'Salaries',
    'Transport',
    'Packaging',
    'Maintenance',
    'Marketing',
    'Other',
  ];
}

class ExpenseModel {
  final String id;
  final String title;
  final String category;
  final double amount;
  final String paymentMethod; // 'CASH' | 'BANK' | 'CARD'
  final DateTime date;
  final String? notes;
  final String? recordedById;
  final String? recordedByName;

  ExpenseModel({
    required this.id,
    required this.title,
    required this.category,
    required this.amount,
    this.paymentMethod = 'CASH',
    required this.date,
    this.notes,
    this.recordedById,
    this.recordedByName,
  });

  ExpenseModel copyWith({
    String? id,
    String? title,
    String? category,
    double? amount,
    String? paymentMethod,
    DateTime? date,
    String? notes,
    String? recordedById,
    String? recordedByName,
  }) {
    return ExpenseModel(
      id: id ?? this.id,
      title: title ?? this.title,
      category: category ?? this.category,
      amount: amount ?? this.amount,
      paymentMethod: paymentMethod ?? this.paymentMethod,
      date: date ?? this.date,
      notes: notes ?? this.notes,
      recordedById: recordedById ?? this.recordedById,
      recordedByName: recordedByName ?? this.recordedByName,
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'title': title,
      'category': category,
      'amount': amount,
      'paymentMethod': paymentMethod,
      'date': Timestamp.fromDate(date),
      'notes': notes,
      'recordedById': recordedById,
      'recordedByName': recordedByName,
    };
  }

  factory ExpenseModel.fromMap(Map<String, dynamic> map, {String? id}) {
    DateTime parseDate(dynamic val) {
      if (val is Timestamp) return val.toDate();
      if (val is int) return DateTime.fromMillisecondsSinceEpoch(val);
      if (val is String) return DateTime.tryParse(val) ?? DateTime.now();
      return DateTime.now();
    }

    return ExpenseModel(
      id: id ?? map['id'] ?? '',
      title: map['title'] ?? '',
      category: map['category'] ?? 'Other',
      amount: (map['amount'] ?? 0.0).toDouble(),
      paymentMethod: map['paymentMethod'] ?? 'CASH',
      date: parseDate(map['date']),
      notes: map['notes'],
      recordedById: map['recordedById'],
      recordedByName: map['recordedByName'],
    );
  }
}
