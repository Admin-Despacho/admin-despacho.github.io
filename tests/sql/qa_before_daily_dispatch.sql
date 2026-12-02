-- Solo en el PostgreSQL temporal: el catálogo de tareas no ejecuta comandos.
create schema if not exists cron; create schema if not exists net;
create table if not exists cron.job(jobid serial primary key, jobname text unique, schedule text, command text);
create or replace function cron.schedule(p_name text, p_sched text, p_cmd text) returns bigint language sql as $f$
  insert into cron.job(jobname, schedule, command) values (p_name, p_sched, p_cmd) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $f$;
select cron.schedule('okd-comunicaciones-despachador', '* * * * *', 'select ''https://uqwilzzeyfuatlmwzxna.supabase.co/functions/v1/comm-dispatcher''');
