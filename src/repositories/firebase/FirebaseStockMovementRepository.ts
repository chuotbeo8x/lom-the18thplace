import {
  collection,
  doc,
  getDocs,
  query,
  where,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { StockMovement } from '../../types';
import { IStockMovementRepository } from '../types';

export class FirebaseStockMovementRepository implements IStockMovementRepository {
  private collectionName = 'stockMovements';

  async getAll(orgId: string): Promise<StockMovement[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as StockMovement);
  }

  async getByLocation(locationId: string): Promise<StockMovement[]> {
    const q = query(collection(db, this.collectionName), where('locationId', '==', locationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as StockMovement);
  }

  async getByItem(inventoryItemId: string): Promise<StockMovement[]> {
    const q = query(collection(db, this.collectionName), where('inventoryItemId', '==', inventoryItemId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as StockMovement);
  }

  async saveAll(movements: StockMovement[]): Promise<void> {
    const batch = writeBatch(db);
    movements.forEach((mov) => {
      const ref = doc(db, this.collectionName, mov.id);
      batch.set(ref, mov, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (movements: StockMovement[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(
      q,
      (snap) => {
        const movements = snap.docs.map((doc) => doc.data() as StockMovement);
        // Sort descending by createdAt
        movements.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        onData(movements);
      },
      (error) => {
        console.warn('StockMovements subscription error:', error);
      }
    );
  }
}
