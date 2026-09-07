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
import { Asset } from '../../types';
import { IAssetRepository } from '../types';

export class FirebaseAssetRepository implements IAssetRepository {
  private collectionName = 'assets';

  async getAll(orgId: string): Promise<Asset[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as Asset);
  }

  async getByLocation(locationId: string): Promise<Asset[]> {
    const q = query(collection(db, this.collectionName), where('locationId', '==', locationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as Asset);
  }

  async save(asset: Asset): Promise<void> {
    const docRef = doc(db, this.collectionName, asset.id);
    await setDoc(docRef, asset, { merge: true });
  }

  async saveAll(assets: Asset[]): Promise<void> {
    const batch = writeBatch(db);
    assets.forEach((a) => {
      const ref = doc(db, this.collectionName, a.id);
      batch.set(ref, a, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (assets: Asset[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(q, (snap) => {
      const assets = snap.docs.map((doc) => doc.data() as Asset);
      onData(assets);
    }, (error) => {
      console.warn('Assets subscription error:', error);
    });
  }
}
