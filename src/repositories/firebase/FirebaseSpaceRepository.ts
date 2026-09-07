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
import { Space } from '../../types';
import { ISpaceRepository } from '../types';

export class FirebaseSpaceRepository implements ISpaceRepository {
  private collectionName = 'spaces';

  async getAll(orgId: string): Promise<Space[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as Space);
  }

  async getByLocation(locationId: string): Promise<Space[]> {
    const q = query(collection(db, this.collectionName), where('locationId', '==', locationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as Space);
  }

  async getById(id: string): Promise<Space | null> {
    const docRef = doc(db, this.collectionName, id);
    const snap = await getDoc(docRef);
    return snap.exists() ? (snap.data() as Space) : null;
  }

  async save(space: Space): Promise<void> {
    const docRef = doc(db, this.collectionName, space.id);
    await setDoc(docRef, space, { merge: true });
  }

  async saveAll(spaces: Space[]): Promise<void> {
    const batch = writeBatch(db);
    spaces.forEach((sp) => {
      const ref = doc(db, this.collectionName, sp.id);
      batch.set(ref, sp, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (spaces: Space[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(q, (snap) => {
      const spaces = snap.docs.map((doc) => doc.data() as Space);
      onData(spaces);
    }, (error) => {
      console.warn('Spaces subscription error:', error);
    });
  }
}
