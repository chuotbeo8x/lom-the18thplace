import {
  collection,
  doc,
  getDocs,
  setDoc,
  query,
  where,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { InventoryItem } from '../../types';
import { IInventoryItemRepository } from '../types';

export class FirebaseInventoryItemRepository implements IInventoryItemRepository {
  private collectionName = 'inventoryItems';

  async getAll(orgId: string): Promise<InventoryItem[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as InventoryItem);
  }

  async save(item: InventoryItem): Promise<void> {
    const docRef = doc(db, this.collectionName, item.id);
    await setDoc(docRef, item, { merge: true });
  }

  async saveAll(items: InventoryItem[]): Promise<void> {
    const batch = writeBatch(db);
    items.forEach((item) => {
      const ref = doc(db, this.collectionName, item.id);
      batch.set(ref, item, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (items: InventoryItem[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((doc) => doc.data() as InventoryItem);
        onData(items);
      },
      (error) => {
        console.warn('InventoryItems subscription error:', error);
      }
    );
  }
}
