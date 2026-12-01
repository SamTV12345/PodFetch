import {type FC, useState} from "react";
import {$api} from "../utils/http";
import {useQueryClient} from "@tanstack/react-query";
import type {components} from "../../schema";

export type EditableHeadingProps = {
    initialText: string;
    allowedToEdit?: boolean;
    podcastId: string
}

export const EditableHeading: FC<EditableHeadingProps> = ({initialText, allowedToEdit, podcastId})=>{
    const [text, setText] = useState<string>(initialText);
    const updateTitleOfPodcast = $api.useMutation('put', '/api/v1/podcasts/{id}/name')
    const queryClient = useQueryClient()
    const _queryClient2 = $api.useQuery('get', '/api/v1/podcasts/{id}', {
        params: {
            path: {
                id: podcastId
            }
        }
    })

    return (
        <h1 onBlur={()=>{
            updateTitleOfPodcast.mutateAsync({
                params: {
                    path: {
                        id: podcastId
                    }
                },
                body: {
                    name: text
                }
            }).then(()=>{
                queryClient.setQueryData(['get', '/api/v1/podcasts/{id}',        { params: {
                    path: {
                        id: podcastId
                    }
                }}], (oldData: components['schemas']['PodcastDto'])=>({...oldData, name: text}))
            })
        }} className="inline align-middle mr-2 font-bold leading-none! text-3xl xs:text-4xl ui-text" contentEditable={allowedToEdit} suppressContentEditableWarning={allowedToEdit} onInput={(event)=>{
            setText(event.currentTarget.textContent ?? '')
        }}>
            {initialText}
        </h1>
    );
}
