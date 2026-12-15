// Local-only auth simulation. No Supabase users or orders are created.
import React from 'react'
import {createRoot} from 'react-dom/client'
import {BrowserRouter} from 'react-router-dom'
import ChatlingChat from '../../src/ChatlingChat'
const key='sereine:qa:chat-login',listeners=new Set()
let session=JSON.parse(sessionStorage.getItem(key)||'null')
const authClient={auth:{onAuthStateChange(fn){listeners.add(fn);queueMicrotask(()=>listeners.has(fn)&&fn('INITIAL_SESSION',session));return {data:{subscription:{unsubscribe:()=>listeners.delete(fn)}}}}}}
function login(user){session={user:{id:`qa-${user}`},access_token:`test.${btoa(JSON.stringify({session_id:crypto.randomUUID()}))}.test`};sessionStorage.setItem(key,JSON.stringify(session));listeners.forEach(fn=>fn('SIGNED_IN',session))}
function logout(){session=null;sessionStorage.removeItem(key);listeners.forEach(fn=>fn('SIGNED_OUT',null))}
createRoot(document.getElementById('root')).render(<BrowserRouter><main style={{fontFamily:'sans-serif',padding:32}}><h1>Chat session QA</h1><p>Local simulated account: {session?.user.id||'guest'}</p><p>No real account is signed in here. The Chatling widget is real.</p><button onClick={()=>login('a')}>New login A</button> <button onClick={()=>login('b')}>New login B</button> <button onClick={()=>listeners.forEach(fn=>fn('TOKEN_REFRESHED',session))}>Refresh token</button> <button onClick={logout}>Sign out</button></main><ChatlingChat authClient={authClient}/></BrowserRouter>)
