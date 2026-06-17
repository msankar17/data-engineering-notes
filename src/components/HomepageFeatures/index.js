import Heading from '@theme/Heading';
import styles from './styles.module.css';

const ExpertiseList = [
  {
    title: 'Data Ingestion',
    icon: '⇄',
    items: ['Kinesis Streams', 'Kafka', 'AWS DMS', 'AppFlow (API ingestion)'],
  },
  {
    title: 'Data Processing',
    icon: '⚙',
    items: ['EMR', 'Glue', 'Lambda (Python)', 'ECS containers', 'Spark'],
  },
  {
    title: 'Data Storage & Access',
    icon: '⛁',
    items: [
      'SQL engines (MySQL, SQL Server, Postgres)',
      'Graph (Neptune, openCypher)',
      'Document (MongoDB)',
      'Key/value (DynamoDB)',
      'Warehouse (Redshift, Snowflake)',
      'Wide column (Keyspaces)',
    ],
  },
  {
    title: 'Data Orchestration',
    icon: '◎',
    items: ['Step Functions', 'MWAA', 'EventBridge'],
  },
  {
    title: 'Data Analytics',
    icon: '◫',
    items: ['Elasticsearch', 'Athena', 'Presto'],
  },
  {
    title: 'Business Intelligence',
    icon: '▤',
    items: ['Amazon QuickSight'],
  },
];

function ExpertiseCard({title, icon, items}) {
  return (
    <div className={'col col--4 margin-bottom--lg'}>
      <div className={styles.card}>
        <div className={styles.iconBadge}>{icon}</div>
        <Heading as="h3" className={styles.cardTitle}>
          {title}
        </Heading>
        <ul className={styles.cardList}>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function HomepageFeatures() {
  return (
    <section className={styles.features}>
      <div className="container">
        <Heading as="h2" className="text--center margin-bottom--sm">
          Areas of expertise
        </Heading>
        <p className={styles.sectionSubtitle}>
          The technology layers I've built and led teams through, end to end.
        </p>
        <div className="row">
          {ExpertiseList.map((props) => (
            <ExpertiseCard key={props.title} {...props} />
          ))}
        </div>
      </div>
    </section>
  );
}
