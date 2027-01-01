-- Only run on an empty production cluster, as the bootstrap administrator.
\set ON_ERROR_STOP on
\getenv id CLUSTER_ID
\getenv password GAME_DB_PASSWORD
select 'cuutieu_' || :'id' as game \gset
create role :"game" login password :'password';
create database :"game" owner :"game";
revoke connect on database :"game" from public;
\connect :game
set role :"game";
create table public.cluster_identity (
  cluster_id text primary key check (cluster_id in ('s1', 's2'))
);
insert into public.cluster_identity values (:'id');
