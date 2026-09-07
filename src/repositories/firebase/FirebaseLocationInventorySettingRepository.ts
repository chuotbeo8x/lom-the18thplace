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
import { LocationInventorySetting } from '../../types';
import { ILocationInventorySettingRepository } from '../types';

export class FirebaseLocationInventorySettingRepository implements ILocationInventorySettingRepository {
  private collectionName = 'locationInventorySettings';

  async getAll(orgId: string): Promise<LocationInventorySetting[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as LocationInventorySetting);
  }

  async getByLocation(locationId: string): Promise<LocationInventorySetting[]> {
    const q = query(collection(db, this.collectionName), where('locationId', '==', locationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as LocationInventorySetting);
  }

  async save(setting: LocationInventorySetting): Promise<void> {
    const docRef = doc(db, this.collectionName, setting.id);
    await setDoc(docRef, setting, { merge: true });
  }

  async saveAll(settings: LocationInventorySetting[]): Promise<void> {
    const batch = writeBatch(db);
    settings.forEach((s) => {
      const ref = doc(db, this.collectionName, s.id);
      batch.set(ref, s, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (settings: LocationInventorySetting[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(
      q,
      (snap) => {
        const settings = snap.docs.map((doc) => doc.data() as LocationInventorySetting);
        onData(settings);
      },
      (error) => {
        console.warn('LocationInventorySettings subscription error:', error);
      }
    );
  }
}
