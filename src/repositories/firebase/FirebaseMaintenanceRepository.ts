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
import { MaintenanceIssue } from '../../types';
import { IMaintenanceIssueRepository } from '../types';

export class FirebaseMaintenanceRepository implements IMaintenanceIssueRepository {
  private collectionName = 'maintenanceIssues';

  async getAll(orgId: string): Promise<MaintenanceIssue[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as MaintenanceIssue);
  }

  async getByLocation(locationId: string): Promise<MaintenanceIssue[]> {
    const q = query(collection(db, this.collectionName), where('locationId', '==', locationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as MaintenanceIssue);
  }

  async save(issue: MaintenanceIssue): Promise<void> {
    const docRef = doc(db, this.collectionName, issue.id);
    await setDoc(docRef, issue, { merge: true });
  }

  async saveAll(issues: MaintenanceIssue[]): Promise<void> {
    const batch = writeBatch(db);
    issues.forEach((i) => {
      const ref = doc(db, this.collectionName, i.id);
      batch.set(ref, i, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (issues: MaintenanceIssue[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(q, (snap) => {
      const issues = snap.docs.map((doc) => doc.data() as MaintenanceIssue);
      onData(issues);
    }, (error) => {
      console.warn('Maintenance subscription error:', error);
    });
  }
}
