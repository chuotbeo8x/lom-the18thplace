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
import { Task } from '../../types';
import { ITaskRepository } from '../types';

export class FirebaseTaskRepository implements ITaskRepository {
  private collectionName = 'tasks';

  async getAll(orgId: string): Promise<Task[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as Task);
  }

  async getByLocation(locationId: string): Promise<Task[]> {
    const q = query(collection(db, this.collectionName), where('locationId', '==', locationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as Task);
  }

  async save(task: Task): Promise<void> {
    const docRef = doc(db, this.collectionName, task.id);
    await setDoc(docRef, task, { merge: true });
  }

  async saveAll(tasks: Task[]): Promise<void> {
    const batch = writeBatch(db);
    tasks.forEach((t) => {
      const ref = doc(db, this.collectionName, t.id);
      batch.set(ref, t, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (tasks: Task[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(q, (snap) => {
      const tasks = snap.docs.map((doc) => doc.data() as Task);
      onData(tasks);
    }, (error) => {
      console.warn('Tasks subscription error:', error);
    });
  }
}
