import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, type User } from "firebase/auth";
import {
  doc,
  getDoc,
  getFirestore,
  increment,
  runTransaction,
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBItXs4axMyNFZvF4nWK1vE_tG7PzH1Cb8",
  authDomain: "portfolio-d42f8.firebaseapp.com",
  projectId: "portfolio-d42f8",
  storageBucket: "portfolio-d42f8.firebasestorage.app",
  messagingSenderId: "195572618210",
  appId: "1:195572618210:web:ca503a9b201243688f9fbb",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
let userPromise: Promise<User> | undefined;

function getAnonymousUser() {
  userPromise ??= auth.currentUser
    ? Promise.resolve(auth.currentUser)
    : signInAnonymously(auth).then(({ user }) => user);
  return userPromise;
}

/** Registers one like per anonymous visitor and per post. */
export async function likePost(postId: string): Promise<boolean> {
  const user = await getAnonymousUser();
  const postRef = doc(db, "feedPosts", postId);
  const voterRef = doc(db, "feedPosts", postId, "voters", user.uid);

  return runTransaction(db, async (transaction) => {
    if ((await transaction.get(voterRef)).exists()) return false;

    transaction.set(voterRef, { createdAt: new Date() });
    transaction.set(postRef, { likes: increment(1) }, { merge: true });
    return true;
  });
}

export async function getPostLikes(postId: string): Promise<number> {
  const snapshot = await getDoc(doc(db, "feedPosts", postId));
  return snapshot.exists() ? Number(snapshot.data().likes ?? 0) : 0;
}
