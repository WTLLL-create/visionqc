-- 审核记录补充版本号：记录每次操作发生时的任务乐观锁版本
ALTER TABLE review_records
    ADD COLUMN version INT NOT NULL DEFAULT 0 AFTER comment;
