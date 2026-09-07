import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Organization } from '../../types';
import { IOrganizationRepository } from '../types';

export class FirebaseOrganizationRepository implements IOrganizationRepository {
  private collectionName = 'organizations';

  async get(): Promise<Organization | null> {
    const docRef = doc(db, this.collectionName, 'org-nexus');
    const snap = await getDoc(docRef);
    return snap.exists() ? (snap.data() as Organization) : null;
  }

  async save(org: Organization): Promise<void> {
    const docRef = doc(db, this.collectionName, org.id);
    await setDoc(docRef, org, { merge: true });
  }

  subscribe(onData: (org: Organization | null) => void): () => void {
    const docRef = doc(db, this.collectionName, 'org-nexus');
    return onSnapshot(docRef, (snap) => {
      onData(snap.exists() ? (snap.data() as Organization) : null);
    }, (error) => {
      console.warn('Organization subscription error:', error);
    });
  }
}
