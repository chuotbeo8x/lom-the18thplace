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
import { StockLocation } from '../../types';
import { IStockLocationRepository } from '../types';

export class FirebaseStockLocationRepository implements IStockLocationRepository {
  private collectionName = 'stockLocations';

  async getAll(orgId: string): Promise<StockLocation[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as StockLocation);
  }

  async getByLocation(locationId: string): Promise<StockLocation[]> {
    const q = query(collection(db, this.collectionName), where('locationId', '==', locationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as StockLocation);
  }

  async save(location: StockLocation): Promise<void> {
    const docRef = doc(db, this.collectionName, location.id);
    await setDoc(docRef, location, { merge: true });
  }

  async saveAll(locations: StockLocation[]): Promise<void> {
    const batch = writeBatch(db);
    locations.forEach((loc) => {
      const ref = doc(db, this.collectionName, loc.id);
      batch.set(ref, loc, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (locations: StockLocation[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(
      q,
      (snap) => {
        const locations = snap.docs.map((doc) => doc.data() as StockLocation);
        onData(locations);
      },
      (error) => {
        console.warn('StockLocations subscription error:', error);
      }
    );
  }
}
