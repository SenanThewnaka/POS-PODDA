import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:sme_buddy/features/reports/expense_model.dart';
import 'package:sme_buddy/features/users/user_model.dart';
import 'package:sme_buddy/features/users/user_repository.dart';

final expenseRepositoryProvider = Provider<ExpenseRepository>((ref) {
  final userProfile = ref.watch(userProfileProvider).value;
  if (userProfile == null) {
    throw Exception("ExpenseRepository accessed without user profile");
  }
  return ExpenseRepository(userProfile);
});

final expensesStreamProvider = StreamProvider.autoDispose<List<ExpenseModel>>((ref) {
  return ref.watch(expenseRepositoryProvider).getExpensesStream();
});

class ExpenseRepository {
  final UserModel currentUser;

  ExpenseRepository(this.currentUser);

  CollectionReference get _expensesCollection => FirebaseFirestore.instance
      .collection('shops')
      .doc(currentUser.shopId)
      .collection('expenses');

  Stream<List<ExpenseModel>> getExpensesStream() {
    return _expensesCollection
        .orderBy('date', descending: true)
        .snapshots()
        .map((snap) => snap.docs
            .map((doc) => ExpenseModel.fromMap(doc.data() as Map<String, dynamic>, id: doc.id))
            .toList());
  }

  Future<List<ExpenseModel>> getExpensesInRange(DateTime start, DateTime end) async {
    final snap = await _expensesCollection
        .where('date', isGreaterThanOrEqualTo: Timestamp.fromDate(start))
        .where('date', isLessThanOrEqualTo: Timestamp.fromDate(end))
        .get();
    return snap.docs
        .map((doc) => ExpenseModel.fromMap(doc.data() as Map<String, dynamic>, id: doc.id))
        .toList();
  }

  Future<void> addExpense(ExpenseModel expense) async {
    final docRef = expense.id.isEmpty ? _expensesCollection.doc() : _expensesCollection.doc(expense.id);
    final toSave = expense.copyWith(
      id: docRef.id,
      recordedById: currentUser.uid,
      recordedByName: currentUser.name,
    );
    await docRef.set(toSave.toMap());
  }

  Future<void> deleteExpense(String id) async {
    await _expensesCollection.doc(id).delete();
  }
}
