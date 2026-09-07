import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { StockBalance } from '../../types';
import { IStockBalanceRepository } from '../types';

export class FirebaseStockBalanceRepository implements IStockBalanceRepository {
  private collectionName = 'stockBalances';

  static getBalanceDocId(inventoryItemId: string, stockLocationId: string): string {
    return `${inventoryItemId}_${stockLocationId}`;
  }

  async getAll(orgId: string): Promise<StockBalance[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as StockBalance);
  }

  async getByLocation(locationId: string): Promise<StockBalance[]> {
    const q = query(collection(db, this.collectionName), where('locationId', '==', locationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as StockBalance);
  }

  async getByStockLocation(stockLocationId: string): Promise<StockBalance[]> {
    const q = query(collection(db, this.collectionName), where('stockLocationId', '==', stockLocationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as StockBalance);
  }

  async get(inventoryItemId: string, stockLocationId: string): Promise<StockBalance | null> {
    const docId = FirebaseStockBalanceRepository.getBalanceDocId(inventoryItemId, stockLocationId);
    const snap = await getDoc(doc(db, this.collectionName, docId));
    if (!snap.exists()) return null;
    return snap.data() as StockBalance;
  }

  async saveAll(balances: StockBalance[]): Promise<void> {
    const batch = writeBatch(db);
    balances.forEach((bal) => {
      const docId = FirebaseStockBalanceRepository.getBalanceDocId(bal.inventoryItemId, bal.stockLocationId);
      const ref = doc(db, this.collectionName, docId);
      batch.set(ref, { ...bal, id: docId }, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (balances: StockBalance[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(
      q,
      (snap) => {
        const balances = snap.docs.map((doc) => doc.data() as StockBalance);
        onData(balances);
      },
      (error) => {
        console.warn('StockBalances subscription error:', error);
      }
    );
  }
}
