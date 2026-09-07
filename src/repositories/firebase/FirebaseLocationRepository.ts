import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  query,
  where,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Location } from '../../types';
import { ILocationRepository } from '../types';

export class FirebaseLocationRepository implements ILocationRepository {
  private collectionName = 'locations';

  async getAll(orgId: string): Promise<Location[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as Location);
  }

  async getById(id: string): Promise<Location | null> {
    const docRef = doc(db, this.collectionName, id);
    const snap = await getDoc(docRef);
    return snap.exists() ? (snap.data() as Location) : null;
  }

  async save(location: Location): Promise<void> {
    const docRef = doc(db, this.collectionName, location.id);
    await setDoc(docRef, location, { merge: true });
  }

  async saveAll(locations: Location[]): Promise<void> {
    const batch = writeBatch(db);
    locations.forEach((loc) => {
      const ref = doc(db, this.collectionName, loc.id);
      batch.set(ref, loc, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (locations: Location[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(q, (snap) => {
      const locations = snap.docs.map((doc) => doc.data() as Location);
      onData(locations);
    }, (error) => {
      console.warn('Locations subscription error:', error);
    });
  }
}
