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
import { InventoryCategory } from '../../types';
import { IInventoryCategoryRepository } from '../types';

export class FirebaseInventoryCategoryRepository implements IInventoryCategoryRepository {
  private collectionName = 'inventoryCategories';

  async getAll(orgId: string): Promise<InventoryCategory[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as InventoryCategory);
  }

  async save(category: InventoryCategory): Promise<void> {
    const docRef = doc(db, this.collectionName, category.id);
    await setDoc(docRef, category, { merge: true });
  }

  async saveAll(categories: InventoryCategory[]): Promise<void> {
    const batch = writeBatch(db);
    categories.forEach((cat) => {
      const ref = doc(db, this.collectionName, cat.id);
      batch.set(ref, cat, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (categories: InventoryCategory[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(
      q,
      (snap) => {
        const categories = snap.docs.map((doc) => doc.data() as InventoryCategory);
        onData(categories);
      },
      (error) => {
        console.warn('InventoryCategories subscription error:', error);
      }
    );
  }
}
