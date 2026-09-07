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
import { Person } from '../../types';
import { IPersonRepository } from '../types';

export class FirebasePersonRepository implements IPersonRepository {
  private collectionName = 'people';

  async getAll(orgId: string): Promise<Person[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as Person);
  }

  async getById(id: string): Promise<Person | null> {
    const docRef = doc(db, this.collectionName, id);
    const snap = await getDoc(docRef);
    return snap.exists() ? (snap.data() as Person) : null;
  }

  async save(person: Person): Promise<void> {
    const docRef = doc(db, this.collectionName, person.id);
    await setDoc(docRef, person, { merge: true });
  }

  async saveAll(people: Person[]): Promise<void> {
    const batch = writeBatch(db);
    people.forEach((p) => {
      const ref = doc(db, this.collectionName, p.id);
      batch.set(ref, p, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (people: Person[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(q, (snap) => {
      const people = snap.docs.map((doc) => doc.data() as Person);
      onData(people);
    }, (error) => {
      console.warn('People subscription error:', error);
    });
  }
}
