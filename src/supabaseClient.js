import { createClient } from '@supabase/supabase-js'

export const supabaseUrl = 'https://izbfzufduhsdkpgdrrgv.supabase.co';
export const supabasePublishableKey = 'sb_publishable_op8DUSkfrehk8epMyu7knw_alDDg6xu';

export const supabase = createClient(supabaseUrl, supabasePublishableKey)
