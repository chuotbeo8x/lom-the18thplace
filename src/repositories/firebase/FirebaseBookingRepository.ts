import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  query,
  where,
  onSnapshot,
  runTransaction,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Booking, ActivityLog, SpaceLock, SpaceReservationInterval } from '../../types';
import { IBookingRepository } from '../types';

export class FirebaseBookingRepository implements IBookingRepository {
  private collectionName = 'bookings';
  private locksCollectionName = 'spaceLocks';

  async getAll(orgId: string): Promise<Booking[]> {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as Booking);
  }

  async getByLocation(locationId: string): Promise<Booking[]> {
    const q = query(collection(db, this.collectionName), where('locationId', '==', locationId));
    const snap = await getDocs(q);
    return snap.docs.map((doc) => doc.data() as Booking);
  }

  async getById(id: string): Promise<Booking | null> {
    const docRef = doc(db, this.collectionName, id);
    const snap = await getDoc(docRef);
    return snap.exists() ? (snap.data() as Booking) : null;
  }

  /**
   * AUTHORITATIVE RESERVATION LOCKING & TRANSACTIONAL CONCURRENCY CHECK
   *
   * Every space carries a deterministic DocumentReference in `spaceLocks/{spaceId}`.
   * `transaction.get(spaceLockRef)` registers an optimistic read lock inside Firestore's
   * transactional engine. Concurrent transactions contending on the same space lock
   * are serialized by Firestore, preventing double-booking and orphan state across multi-space reservations.
   */
  async createWithConcurrencyCheck(
    bookingData: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<{ success: boolean; booking?: Booking; error?: string }> {
    try {
      if (!bookingData.spaceIds || bookingData.spaceIds.length === 0) {
        return { success: false, error: 'Vui lòng chọn ít nhất một không gian hoặc phòng.' };
      }
      const newStart = new Date(bookingData.startDateTime).getTime();
      const newEnd = new Date(bookingData.endDateTime).getTime();

      if (isNaN(newStart) || isNaN(newEnd) || newStart >= newEnd) {
        return { success: false, error: 'Thời gian nhận phòng phải trước thời gian trả phòng.' };
      }

      const result = await runTransaction(db, async (transaction) => {
        const spaceLockDataMap = new Map<string, SpaceLock>();

        // 1. Transactional reads: Acquire lock reads for ALL requested spaceIds
        for (const spaceId of bookingData.spaceIds) {
          const lockRef = doc(db, this.locksCollectionName, spaceId);
          const lockSnap = await transaction.get(lockRef);

          let lockData: SpaceLock;
          if (lockSnap.exists()) {
            lockData = lockSnap.data() as SpaceLock;
          } else {
            lockData = {
              spaceId,
              organizationId: bookingData.organizationId,
              locationId: bookingData.locationId,
              intervals: [],
              updatedAt: new Date().toISOString(),
            };
          }
          spaceLockDataMap.set(spaceId, lockData);
        }

        // 2. Authoritative overlap check across all requested space locks
        for (const spaceId of bookingData.spaceIds) {
          const lockData = spaceLockDataMap.get(spaceId)!;
          const intervals = lockData.intervals || [];

          for (const inv of intervals) {
            if (inv.status === 'cancelled') continue;

            const existingStart = new Date(inv.startDateTime).getTime();
            const existingEnd = new Date(inv.endDateTime).getTime();

            // Interval rule: newStart < existingEnd && newEnd > existingStart
            if (newStart < existingEnd && newEnd > existingStart) {
              return {
                success: false,
                error: `Xung đột lịch đặt phòng: Không gian ${spaceId} đã có đơn đặt #${inv.bookingId} trong khoảng thời gian này.`,
              };
            }
          }
        }

        // 3. No conflict detected: Commit new booking and update space locks atomically
        const newId = `bk-${Date.now().toString(36)}-${Math.floor(100 + Math.random() * 900)}`;
        const now = new Date().toISOString();

        const newBooking: Booking = {
          ...bookingData,
          id: newId,
          createdAt: now,
          updatedAt: now,
        };

        const newInterval: SpaceReservationInterval = {
          bookingId: newId,
          startDateTime: bookingData.startDateTime,
          endDateTime: bookingData.endDateTime,
          status: bookingData.bookingStatus,
        };

        // Write space lock updates for ALL spaces
        for (const spaceId of bookingData.spaceIds) {
          const lockRef = doc(db, this.locksCollectionName, spaceId);
          const currentLock = spaceLockDataMap.get(spaceId)!;
          const updatedIntervals = [...(currentLock.intervals || []), newInterval];

          const updatedLock: SpaceLock = {
            ...currentLock,
            intervals: updatedIntervals,
            updatedAt: now,
          };
          transaction.set(lockRef, updatedLock, { merge: true });
        }

        // Write booking document
        const bookingRef = doc(db, this.collectionName, newId);
        transaction.set(bookingRef, newBooking);

        // Write activity log
        const activityId = `act-${Date.now().toString(36)}-${Math.floor(100 + Math.random() * 900)}`;
        const activityRef = doc(db, 'activities', activityId);
        const activity: ActivityLog = {
          id: activityId,
          organizationId: bookingData.organizationId,
          locationId: bookingData.locationId,
          actorId: bookingData.createdBy || 'p-owner',
          actorName: bookingData.createdBy || 'Hệ thống',
          entityType: 'booking',
          entityId: newId,
          action: 'BOOKING_CREATED',
          description: `Tạo thành công đơn đặt phòng #${newId} cho ${bookingData.customer.name}`,
          createdAt: now,
        };
        transaction.set(activityRef, activity);

        return { success: true, booking: newBooking };
      });

      return result;
    } catch (err: any) {
      console.error('Booking creation transaction failed:', err);
      return { success: false, error: err.message || 'Lỗi khi tạo đơn đặt phòng trong hệ thống.' };
    }
  }

  /**
   * TRANSACTIONAL CONCURRENCY CHECK FOR BOOKING UPDATES
   */
  async updateWithConcurrencyCheck(
    booking: Booking
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const newStart = new Date(booking.startDateTime).getTime();
      const newEnd = new Date(booking.endDateTime).getTime();

      if (isNaN(newStart) || isNaN(newEnd) || newStart >= newEnd) {
        return { success: false, error: 'Thời gian nhận phòng phải trước thời gian trả phòng.' };
      }

      const result = await runTransaction(db, async (transaction) => {
        const spaceLockDataMap = new Map<string, SpaceLock>();

        for (const spaceId of booking.spaceIds) {
          const lockRef = doc(db, this.locksCollectionName, spaceId);
          const lockSnap = await transaction.get(lockRef);

          let lockData: SpaceLock;
          if (lockSnap.exists()) {
            lockData = lockSnap.data() as SpaceLock;
          } else {
            lockData = {
              spaceId,
              organizationId: booking.organizationId,
              locationId: booking.locationId,
              intervals: [],
              updatedAt: new Date().toISOString(),
            };
          }
          spaceLockDataMap.set(spaceId, lockData);
        }

        for (const spaceId of booking.spaceIds) {
          const lockData = spaceLockDataMap.get(spaceId)!;
          const intervals = lockData.intervals || [];

          for (const inv of intervals) {
            if (inv.bookingId === booking.id || inv.status === 'cancelled') continue;

            const existingStart = new Date(inv.startDateTime).getTime();
            const existingEnd = new Date(inv.endDateTime).getTime();

            if (newStart < existingEnd && newEnd > existingStart) {
              return {
                success: false,
                error: `Xung đột lịch: Không gian bị trùng với đơn #${inv.bookingId}.`,
              };
            }
          }
        }

        const now = new Date().toISOString();
        const updatedBooking = { ...booking, updatedAt: now };

        for (const spaceId of booking.spaceIds) {
          const lockRef = doc(db, this.locksCollectionName, spaceId);
          const currentLock = spaceLockDataMap.get(spaceId)!;

          const filtered = (currentLock.intervals || []).filter((i) => i.bookingId !== booking.id);
          const updatedIntervals = [
            ...filtered,
            {
              bookingId: booking.id,
              startDateTime: booking.startDateTime,
              endDateTime: booking.endDateTime,
              status: booking.bookingStatus,
            },
          ];

          transaction.set(lockRef, { ...currentLock, intervals: updatedIntervals, updatedAt: now }, { merge: true });
        }

        const bookingRef = doc(db, this.collectionName, booking.id);
        transaction.set(bookingRef, updatedBooking, { merge: true });

        return { success: true };
      });

      return result;
    } catch (err: any) {
      return { success: false, error: err.message || 'Cập nhật đơn đặt phòng thất bại.' };
    }
  }

  async updateStatus(
    bookingId: string,
    newStatus: Booking['bookingStatus'],
    locationId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const docRef = doc(db, this.collectionName, bookingId);
      const bookingSnap = await getDoc(docRef);
      if (!bookingSnap.exists()) {
        return { success: false, error: 'Không tìm thấy đơn đặt phòng.' };
      }
      const booking = bookingSnap.data() as Booking;
      const now = new Date().toISOString();

      // Update space locks intervals status
      for (const spaceId of booking.spaceIds) {
        const lockRef = doc(db, this.locksCollectionName, spaceId);
        const lockSnap = await getDoc(lockRef);
        if (lockSnap.exists()) {
          const lockData = lockSnap.data() as SpaceLock;
          const updatedIntervals = (lockData.intervals || []).map((inv) =>
            inv.bookingId === bookingId ? { ...inv, status: newStatus } : inv
          );
          await setDoc(lockRef, { ...lockData, intervals: updatedIntervals, updatedAt: now }, { merge: true });
        }
      }

      await setDoc(docRef, { bookingStatus: newStatus, updatedAt: now }, { merge: true });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Cập nhật trạng thái thất bại.' };
    }
  }

  async saveAll(bookings: Booking[]): Promise<void> {
    const batch = writeBatch(db);
    bookings.forEach((b) => {
      const ref = doc(db, this.collectionName, b.id);
      batch.set(ref, b, { merge: true });
    });
    await batch.commit();
  }

  subscribe(orgId: string, onData: (bookings: Booking[]) => void): () => void {
    const q = query(collection(db, this.collectionName), where('organizationId', '==', orgId));
    return onSnapshot(q, (snap) => {
      const bookings = snap.docs.map((doc) => doc.data() as Booking);
      onData(bookings);
    }, (error) => {
      console.warn('Bookings subscription error:', error);
    });
  }
}
