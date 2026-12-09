import {ReadChatView} from './read-chat-view';
import {requestReadChat} from '@/lib/read-chat-api';
import {useCallback} from 'react';
export function WorkspaceReadChat({tenantId}:{tenantId:string}){const request=useCallback((message:string,signal:AbortSignal)=>requestReadChat(message,signal,tenantId),[tenantId]);return <ReadChatView request={request} simulation={import.meta.env.DEV&&import.meta.env.VITE_LOCAL_RESEARCH==='true'}/>;}
