import 'package:flutter_test/flutter_test.dart';
import 'package:sme_buddy/features/inventory/stock_adjustment_model.dart';
import 'package:sme_buddy/features/inventory/stock_batch_model.dart';
import 'package:sme_buddy/features/procurement/supplier_payment_model.dart';
import 'package:sme_buddy/features/reports/expense_model.dart';
import 'package:sme_buddy/features/reports/sale_model.dart';

void main() {
  group('Sale & ReturnedItem backwards-compatibility & helpers', () {
    test('fromMap handles legacy Sale documents missing return/void fields', () {
      final legacyMap = {
        'id': 'sale_1',
        'timestamp': DateTime(2026, 10, 1).millisecondsSinceEpoch,
        'totalAmount': 1500.0,
        'paymentMethod': 'CASH',
        'amountPaid': 1500.0,
        'isFullyPaid': true,
        'items': [
          {
            'productId': 'p1',
            'productName': 'Sugar 1kg',
            'unitPrice': 500.0,
            'costPrice': 400.0,
            'quantity': 3.0,
            'subTotal': 1500.0,
          },
        ],
      };

      final sale = Sale.fromMap(legacyMap);
      expect(sale.status, 'COMPLETED');
      expect(sale.refundedAmount, 0.0);
      expect(sale.isVoided, false);
      expect(sale.hasReturns, false);
      expect(sale.netAmount, 1500.0);
      expect(sale.returnedQuantityFor('p1'), 0.0);
    });

    test('Sale round-trip serialization with ReturnedItem & partial return', () {
      final returned = ReturnedItem(
        productId: 'p1',
        productName: 'Sugar 1kg',
        quantity: 1.0,
        unitPrice: 500.0,
        costPrice: 400.0,
        refundAmount: 500.0,
      );

      final sale = Sale(
        id: 'sale_2',
        timestamp: DateTime(2026, 10, 2),
        totalAmount: 1500.0,
        paymentMethod: 'CASH',
        amountPaid: 1500.0,
        status: 'PARTIALLY_RETURNED',
        refundedAmount: 500.0,
        voidReason: 'Customer Return',
        voidedBy: 'Owner',
        returnedItems: [returned],
        items: [
          SaleItem(
            productId: 'p1',
            productName: 'Sugar 1kg',
            unitPrice: 500.0,
            costPrice: 400.0,
            quantity: 3.0,
            subTotal: 1500.0,
          ),
        ],
      );

      final map = sale.toMap();
      final decoded = Sale.fromMap(map);

      expect(decoded.status, 'PARTIALLY_RETURNED');
      expect(decoded.hasReturns, true);
      expect(decoded.isVoided, false);
      expect(decoded.netAmount, 1000.0);
      expect(decoded.returnedQuantityFor('p1'), 1.0);
      expect(decoded.voidReason, 'Customer Return');
      expect(decoded.voidedBy, 'Owner');
    });
  });

  group('ERP Models round-trip serialization', () {
    test('ExpenseModel toMap and fromMap', () {
      final now = DateTime(2026, 11, 1, 10, 30);
      final expense = ExpenseModel(
        id: 'exp_1',
        title: 'Shop Electricity',
        category: 'Utilities',
        amount: 4500.0,
        paymentMethod: 'BANK',
        date: now,
        notes: 'CEB October bill',
        recordedById: 'u1',
        recordedByName: 'Senan',
      );

      final decoded = ExpenseModel.fromMap(expense.toMap(), id: 'exp_1');
      expect(decoded.id, 'exp_1');
      expect(decoded.title, 'Shop Electricity');
      expect(decoded.category, 'Utilities');
      expect(decoded.amount, 4500.0);
      expect(decoded.paymentMethod, 'BANK');
      expect(decoded.notes, 'CEB October bill');
    });

    test('SupplierPaymentModel toMap and fromMap', () {
      final now = DateTime(2026, 11, 2, 14, 0);
      final payment = SupplierPaymentModel(
        id: 'sp_1',
        grnId: 'grn_1',
        grnNumber: 'GRN-1001',
        supplierId: 'sup_1',
        supplierName: 'ABC Distributors',
        amount: 12000.0,
        paymentMethod: 'CHEQUE',
        paidAt: now,
        notes: 'Cheque #4421',
        recordedById: 'u1',
        recordedByName: 'Senan',
      );

      final decoded = SupplierPaymentModel.fromMap(payment.toMap(), id: 'sp_1');
      expect(decoded.grnId, 'grn_1');
      expect(decoded.grnNumber, 'GRN-1001');
      expect(decoded.amount, 12000.0);
      expect(decoded.paymentMethod, 'CHEQUE');
    });

    test('StockAdjustment toMap and fromMap', () {
      final now = DateTime(2026, 11, 3, 9, 15);
      final adj = StockAdjustment(
        id: 'adj_1',
        productId: 'p1',
        productName: 'Milk Packet',
        batchId: 'b1',
        quantityChange: -4.0,
        previousStock: 20.0,
        newStock: 16.0,
        reason: 'Expired',
        notes: 'Batch expired',
        costImpact: 400.0,
        adjustedAt: now,
        adjustedById: 'u1',
        adjustedByName: 'Senan',
      );

      final decoded = StockAdjustment.fromMap(adj.toMap(), id: 'adj_1');
      expect(decoded.quantityChange, -4.0);
      expect(decoded.previousStock, 20.0);
      expect(decoded.newStock, 16.0);
      expect(decoded.reason, 'Expired');
      expect(decoded.costImpact, 400.0);
    });

    test('StockBatch handles both null and populated expiryDate & batchNumber', () {
      final legacyBatch = StockBatch.fromMap({
        'id': 'b_old',
        'productId': 'p1',
        'costPrice': 100.0,
        'sellingPrice': 120.0,
        'currentStock': 10.0,
        'createdAt': DateTime(2026, 10, 1).millisecondsSinceEpoch,
      });
      expect(legacyBatch.expiryDate, isNull);
      expect(legacyBatch.batchNumber, isNull);

      final exp = DateTime(2026, 12, 31);
      final newBatch = StockBatch(
        id: 'b_new',
        productId: 'p1',
        costPrice: 100.0,
        sellingPrice: 120.0,
        currentStock: 15.0,
        createdAt: DateTime(2026, 11, 1),
        expiryDate: exp,
        batchNumber: 'LOT-99',
      );
      final decoded = StockBatch.fromMap(newBatch.toMap());
      expect(decoded.expiryDate, exp);
      expect(decoded.batchNumber, 'LOT-99');
    });
  });
}
